/**
 * ParametroService — Centralized configuration lookup with in-memory cache.
 *
 * Replaces all hardcoded constants (UMBRAL_RG5824, tolerancia 3-way, IIBB rates)
 * with DB-backed ParametroFiscal + ConfigAsientoCuenta lookups.
 *
 * Cache TTL: 60s (same pattern as event-bus ConfiguracionFuncional cache).
 */

import { prisma } from "@/lib/prisma"

// ─── CACHE ──────────────────────────────────────────────────────────────────

interface CacheEntry<T> {
  data: T
  expiresAt: number
}

const CACHE_TTL_MS = 60_000

const parametroCache = new Map<string, CacheEntry<number>>()
const asientoCuentaCache = new Map<string, CacheEntry<string>>()

function isFresh<T>(entry: CacheEntry<T> | undefined): entry is CacheEntry<T> {
  return !!entry && Date.now() < entry.expiresAt
}

// ─── PARÁMETROS FISCALES ────────────────────────────────────────────────────

/**
 * Obtiene el valor numérico de un parámetro fiscal.
 * Si no existe en DB, retorna el fallback sin cache (para que un seed posterior lo tome).
 */
export async function getParametro(
  empresaId: number,
  clave: string,
  fallback: number,
  pais?: string,
): Promise<number> {
  const cacheKey = `${empresaId}:${clave}:${pais ?? "*"}`
  const cached = parametroCache.get(cacheKey)
  if (isFresh(cached)) return cached.data

  let row: any = null
  try {
    row = await prisma.parametroFiscal.findFirst({
      where: {
        empresaId,
        clave,
        activo: true,
        ...(pais ? { pais } : {}),
        OR: [
          { vigenciaHasta: null },
          { vigenciaHasta: { gte: new Date() } },
        ],
      },
      orderBy: { vigenciaDesde: "desc" },
    })
  } catch {
    // DB not available or model not migrated yet — use fallback
  }

  const valor = row ? Number(row.valor) : fallback
  parametroCache.set(cacheKey, { data: valor, expiresAt: Date.now() + CACHE_TTL_MS })
  return valor
}

// ─── MAPEO DE CUENTAS CONTABLES ─────────────────────────────────────────────

/** Safely query configAsientoCuenta, returning null if model/table is not available */
async function findConfigAsiento(empresaId: number, tipoTransaccion: string, campo: string) {
  try {
    return await prisma.configAsientoCuenta.findUnique({
      where: { empresaId_tipoTransaccion_campo: { empresaId, tipoTransaccion, campo } },
    })
  } catch {
    return null
  }
}

/**
 * Obtiene el código de cuenta contable para un tipo de transacción y campo.
 * Ej: getCuenta(1, "venta", "ingreso") → "4.1"
 */
export async function getCuenta(
  empresaId: number,
  tipoTransaccion: string,
  campo: string,
  fallback: string,
): Promise<string> {
  const cacheKey = `${empresaId}:${tipoTransaccion}:${campo}`
  const cached = asientoCuentaCache.get(cacheKey)
  if (isFresh(cached)) return cached.data

  const row = await findConfigAsiento(empresaId, tipoTransaccion, campo)
  const codigo = row?.cuentaCodigo ?? fallback
  asientoCuentaCache.set(cacheKey, { data: codigo, expiresAt: Date.now() + CACHE_TTL_MS })
  return codigo
}

/**
 * Obtiene el nombre completo "código nombre" para un movimiento contable.
 * Ej: getCuentaLabel(1, "venta", "ingreso") → "4.1 Ventas"
 */
export async function getCuentaLabel(
  empresaId: number,
  tipoTransaccion: string,
  campo: string,
  fallbackCodigo: string,
  fallbackNombre: string,
): Promise<string> {
  const cacheKey = `label:${empresaId}:${tipoTransaccion}:${campo}`
  const cached = asientoCuentaCache.get(cacheKey)
  if (isFresh(cached)) return cached.data

  const row = await findConfigAsiento(empresaId, tipoTransaccion, campo)
  const label = row
    ? `${row.cuentaCodigo} ${row.cuentaNombre ?? ""}`
    : `${fallbackCodigo} ${fallbackNombre}`

  asientoCuentaCache.set(cacheKey, { data: label, expiresAt: Date.now() + CACHE_TTL_MS })
  return label
}

// ─── NUMERADOR ──────────────────────────────────────────────────────────────

/**
 * Atomically increments and returns the next document number for a given type.
 *
 * Antes: findUnique + update(ultimoNumero: leído + 1) → dos requests leían el mismo valor y devolvían el
 * mismo número. Ahora el incremento es atómico (UPDATE ... SET ultimoNumero = ultimoNumero + 1 RETURNING,
 * toma el lock de la fila hasta el commit). Formato de salida sin cambios.
 *
 * Alta del numerador la primera vez: se serializa con una fila-lock en ParametroFiscal (clave
 * `lock:numerador:...`) porque con `sucursal` NULL la unique de Numerador no protege (NULLs distintos en Postgres).
 */
export async function proximoNumero(
  empresaId: number,
  tipoDocumento: string,
  sucursal?: string,
): Promise<{ numero: number; formateado: string }> {
  return prisma.$transaction(async (tx) => {
    const suc = sucursal ?? null
    const donde = { empresaId, tipoDocumento, sucursal: suc }

    const incrementar = async () => {
      const existente = await tx.numerador.findFirst({ where: donde, orderBy: { id: "asc" }, select: { id: true } })
      if (!existente) return null
      // update con increment = atómico: devuelve el valor ya incrementado de ESA fila
      return tx.numerador.update({
        where: { id: existente.id },
        data: { ultimoNumero: { increment: 1 } },
      })
    }

    let numerador = await incrementar()

    if (!numerador) {
      // Primera vez: serializar el alta (otra tx concurrente espera acá hasta el commit de la primera)
      await tx.parametroFiscal.createMany({
        data: [{
          empresaId,
          clave: `lock:numerador:${tipoDocumento}:${suc ?? ""}`,
          pais: "AR",
          valor: 0,
          categoria: "lock",
          descripcion: "Lock de alta de numerador",
          activo: true,
        }],
        skipDuplicates: true,
      })
      numerador = await incrementar() // si la otra tx ya lo creó, lo toma
      if (!numerador) {
        // Fallback: auto-create numerador with default settings
        numerador = await tx.numerador.create({
          data: {
            empresaId,
            tipoDocumento,
            prefijo: tipoDocumento.toUpperCase().slice(0, 4),
            ultimoNumero: 1,
            digitos: 6,
            sucursal: suc,
          },
        })
      }
    }

    const siguiente = numerador.ultimoNumero
    const formateado = numerador.sucursal
      ? `${numerador.prefijo}-${numerador.sucursal}-${String(siguiente).padStart(numerador.digitos, "0")}`
      : `${numerador.prefijo}-${String(siguiente).padStart(numerador.digitos, "0")}`

    return { numero: siguiente, formateado }
  })
}

// ─── CACHE MANAGEMENT ───────────────────────────────────────────────────────

/** Flush all caches (useful after config changes via API). */
export function invalidateConfigCache(): void {
  parametroCache.clear()
  asientoCuentaCache.clear()
}
