/**
 * PIN de cajero del POS (`Usuario.pinCode`) — hash bcrypt + rate limit.
 *
 * - El PIN se guarda hasheado con bcrypt en el mismo campo `pinCode` (String?, sin límite de largo:
 *   un hash bcrypt ocupa 60 caracteres). Un hash se detecta por el prefijo `$2`.
 * - Migración en caliente: si el valor guardado está en texto plano y coincide con el ingresado,
 *   se hashea y se guarda en ese mismo login. Si no coincide, falla como antes.
 * - Rate limit: 5 fallos en 15 minutos por usuario solicitante (el de la sesión) → 429. Los fallos se
 *   cuentan en LogActividad (accion `pos_pin_fallido`, modulo `pos`), igual que el PIN de supervisor
 *   de G-03, pero con otra acción para que los contadores no se mezclen.
 *
 * TODO(post-merge G-03): G-03 (`feat/g03-descuento-supervisor`, lib/pos/descuento-supervisor.ts)
 * tiene la misma lógica (MAX_INTENTOS_PIN = 5, VENTANA_BLOQUEO_MS = 15 min, conteo en LogActividad).
 * No está en main, así que acá se replicó lo mínimo para no depender de esa rama. Después del merge
 * de G-03, unificar en un solo helper (p. ej. lib/pos/pin-rate-limit.ts) parametrizado por acción.
 */
import bcrypt from "bcryptjs"
import { timingSafeEqual } from "node:crypto"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { whereEmpresa, type AuthContext } from "@/lib/auth/empresa-guard"

export const PIN_BCRYPT_ROUNDS = 10
export const MAX_INTENTOS_PIN = 5
export const VENTANA_BLOQUEO_MS = 15 * 60 * 1000
export const ACCION_PIN_FALLIDO = "pos_pin_fallido"

const BCRYPT_RE = /^\$2[aby]?\$\d{2}\$[./A-Za-z0-9]{53}$/

/** true si el valor guardado es un hash bcrypt (`$2a$`, `$2b$`, `$2y$`). */
export function esHashBcrypt(valor: string | null | undefined): boolean {
  return typeof valor === "string" && BCRYPT_RE.test(valor)
}

export async function hashearPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, PIN_BCRYPT_ROUNDS)
}

function igualesEnTiempoConstante(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8")
  const bb = Buffer.from(b, "utf8")
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

/**
 * Compara el PIN ingresado contra el valor guardado (hash o texto plano).
 * `migrar` = true cuando coincidió contra un valor en texto plano y hay que re-guardarlo hasheado.
 */
export async function verificarPinGuardado(
  guardado: string | null | undefined,
  ingresado: string,
): Promise<{ ok: boolean; migrar: boolean }> {
  if (!guardado) return { ok: false, migrar: false }
  if (esHashBcrypt(guardado)) {
    return { ok: await bcrypt.compare(ingresado, guardado), migrar: false }
  }
  const ok = igualesEnTiempoConstante(guardado, ingresado)
  return { ok, migrar: ok }
}

/**
 * Busca el usuario activo de la empresa cuyo PIN coincide. Como los hashes bcrypt llevan salt,
 * no se puede buscar por igualdad en SQL: se recorren los usuarios de la empresa con PIN cargado.
 */
export async function buscarUsuarioPorPin(empresaId: number, pin: string) {
  const candidatos = await prisma.usuario.findMany({
    where: whereEmpresa(empresaId, { activo: true, pinCode: { not: null } }),
    orderBy: { id: "asc" },
    select: { id: true, nombre: true, email: true, rol: true, empresaId: true, pinCode: true },
  })
  for (const u of candidatos) {
    const r = await verificarPinGuardado(u.pinCode, pin)
    if (r.ok) return { usuario: u, migrar: r.migrar }
  }
  return null
}

/** Re-guarda el PIN hasheado sólo si el valor sigue siendo el texto plano leído (evita pisar un cambio concurrente). */
export async function migrarPinAHash(empresaId: number, usuarioId: number, valorActual: string, pin: string) {
  const hash = await hashearPin(pin)
  await prisma.usuario.updateMany({
    where: whereEmpresa(empresaId, { id: usuarioId, pinCode: valorActual }),
    data: { pinCode: hash },
  })
}

// ─── Rate limit ─────────────────────────────────────────────────────────────

export async function intentosFallidosRecientes(usuarioSolicitanteId: number): Promise<number> {
  return prisma.logActividad.count({
    where: {
      modulo: "pos",
      accion: ACCION_PIN_FALLIDO,
      usuarioId: usuarioSolicitanteId,
      createdAt: { gte: new Date(Date.now() - VENTANA_BLOQUEO_MS) },
    },
  })
}

export function ipDe(request: Pick<NextRequest, "headers"> | null | undefined): string | undefined {
  return (
    request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request?.headers.get("x-real-ip") || undefined
  )
}

/** Registra un fallo. Nunca guarda el PIN ingresado. Un fallo del log no cambia la respuesta. */
export async function registrarFalloPin(auth: Pick<AuthContext, "userId" | "empresaId" | "rol">, ip?: string) {
  try {
    await prisma.logActividad.create({
      data: {
        accion: ACCION_PIN_FALLIDO,
        modulo: "pos",
        entidad: "Usuario",
        usuarioId: auth.userId,
        ip,
        detalle: JSON.stringify({ empresaId: auth.empresaId, usuarioId: auth.userId, rol: auth.rol }),
      },
    })
  } catch (e) {
    console.error("[pos-pin] no se pudo registrar el intento fallido", e)
  }
}
