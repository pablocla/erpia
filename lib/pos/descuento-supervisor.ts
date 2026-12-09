/**
 * G-03 (CLV-06 fase 2) — Tope de descuento por rol/empresa, PIN de supervisor y auditoría POS.
 *
 * Sin schema nuevo:
 *  - Tope por empresa y rol  → ParametroFiscal  clave `descuento_max_pct:{rol}` (valor = %)
 *  - PIN de supervisor        → ParametroFiscal  clave `pin_supervisor:{usuarioId}`, categoria `pin_supervisor`,
 *                               hash bcrypt en `descripcion`. El PIN en claro nunca se guarda ni se devuelve.
 *  - Auditoría                → LogActividad (detalle JSON con empresaId, usuario, rol, monto, descuento%, motivo)
 *
 * Todo se acota con `whereEmpresa`: un supervisor de otra empresa nunca puede autorizar.
 */
import bcrypt from "bcryptjs"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { whereEmpresa, type AuthContext } from "@/lib/auth/empresa-guard"
import { normalizarRolSistema } from "@/lib/auth/permisos-guard"
import { getLimitesRol, tienePermiso, type RolSistema } from "@/lib/auth/roles"

/** Roles que pueden autorizar un descuento por encima del tope de otro usuario. */
export const ROLES_SUPERVISOR: ReadonlyArray<RolSistema> = ["dueno", "gerente"]
/** Rol con el que se evalúa a usuarios con rol legacy no catalogado (p. ej. "vendedor"): el tope más bajo con descuentos. */
export const ROL_LEGACY_DESCUENTO: RolSistema = "cajero"

export const PIN_REGEX = /^\d{4,6}$/
export const MAX_INTENTOS_PIN = 5
export const VENTANA_BLOQUEO_MS = 15 * 60 * 1000

export const CLAVE_TOPE_PREFIX = "descuento_max_pct:"
export const CLAVE_PIN_PREFIX = "pin_supervisor:"
export const CATEGORIA_PIN = "pin_supervisor"

export const ACCION_OVERRIDE = "descuento_override"
export const ACCION_PIN_FALLIDO = "pin_supervisor_fallido"

export interface TopeDescuento {
  maxPct: number
  fuente: "empresa" | "rol"
  rolEvaluado: RolSistema
}

export type ResultadoControl =
  | { ok: true; override: OverrideDescuento | null }
  | { ok: false; status: number; body: Record<string, unknown>; headers?: Record<string, string> }

export interface OverrideDescuento {
  solicitanteId: number
  solicitanteRol: string
  supervisorId: number
  supervisorRol: string
  supervisorNombre: string
  descuentoPct: number
  topeSolicitantePct: number
  motivo: string
}

export interface AutorizacionSupervisor {
  pin: string
  motivo?: string
}

// ─── Topes ───────────────────────────────────────────────────────────────────

/** Tope por defecto del catálogo de roles (lib/auth/roles.ts). Sin `descuentoMaxPct` en un rol con permiso = sin tope (100). */
export function topeBasePorRol(rolRaw: string | null | undefined): { maxPct: number; rolEvaluado: RolSistema } {
  const rolEvaluado = normalizarRolSistema(rolRaw) ?? ROL_LEGACY_DESCUENTO
  if (tienePermiso(rolEvaluado, "pos", "dar_descuentos")) {
    return { maxPct: getLimitesRol(rolEvaluado, "pos")?.descuentoMaxPct ?? 100, rolEvaluado }
  }
  // Sin permiso de descuentos en POS: usa el tope de ventas si el rol lo define (p. ej. vendedor_ruta 15%), si no 0.
  return { maxPct: getLimitesRol(rolEvaluado, "ventas")?.descuentoMaxPct ?? 0, rolEvaluado }
}

/** Tope efectivo: override de la empresa (ParametroFiscal) o, si no hay, el del rol. */
export async function resolverTopeDescuento(empresaId: number, rolRaw: string | null | undefined): Promise<TopeDescuento> {
  const base = topeBasePorRol(rolRaw)
  const override = await prisma.parametroFiscal.findFirst({
    where: whereEmpresa(empresaId, { clave: `${CLAVE_TOPE_PREFIX}${base.rolEvaluado}`, activo: true }),
  })
  if (override) {
    const v = Number(override.valor)
    if (Number.isFinite(v)) {
      return { maxPct: Math.min(100, Math.max(0, v)), fuente: "empresa", rolEvaluado: base.rolEvaluado }
    }
  }
  return { maxPct: base.maxPct, fuente: "rol", rolEvaluado: base.rolEvaluado }
}

/** Mayor descuento efectivo de la venta: descuento de línea + descuento global (misma suma que usa el cálculo de totales). */
export function descuentoEfectivoMaximo(lineas: Array<{ descuento?: number }>, descuentoGlobal = 0): number {
  return lineas.reduce((max, l) => Math.max(max, Number(l.descuento ?? 0) + Number(descuentoGlobal || 0)), 0)
}

// ─── PIN de supervisor ───────────────────────────────────────────────────────

/** PINs triviales (0000, 1111, 1234, 4321…) no se aceptan. */
export function pinEsDebil(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true
  const d = pin.split("").map(Number)
  const asc = d.every((n, i) => i === 0 || n === d[i - 1] + 1)
  const desc = d.every((n, i) => i === 0 || n === d[i - 1] - 1)
  return asc || desc
}

export async function guardarPinSupervisor(empresaId: number, usuarioId: number, pin: string): Promise<void> {
  const hash = await bcrypt.hash(pin, 10)
  const clave = `${CLAVE_PIN_PREFIX}${usuarioId}`
  const existente = await prisma.parametroFiscal.findFirst({ where: whereEmpresa(empresaId, { clave }) })
  if (existente) {
    await prisma.parametroFiscal.update({
      where: { id: existente.id },
      data: { descripcion: hash, activo: true },
    })
  } else {
    await prisma.parametroFiscal.create({
      data: { empresaId, clave, valor: 0, descripcion: hash, categoria: CATEGORIA_PIN, activo: true },
    })
  }
}

export async function tienePinSupervisor(empresaId: number, usuarioId: number): Promise<boolean> {
  const row = await prisma.parametroFiscal.findFirst({
    where: whereEmpresa(empresaId, { clave: `${CLAVE_PIN_PREFIX}${usuarioId}`, activo: true }),
  })
  return Boolean(row?.descripcion)
}

/** Busca, solo entre los supervisores activos de ESTA empresa, a quien tenga ese PIN. */
async function buscarSupervisorPorPin(empresaId: number, pin: string) {
  const rows = await prisma.parametroFiscal.findMany({
    where: whereEmpresa(empresaId, { categoria: CATEGORIA_PIN, activo: true }),
  })
  const ids = rows
    .map((r: { clave: string }) => Number(String(r.clave).slice(CLAVE_PIN_PREFIX.length)))
    .filter((n: number) => Number.isInteger(n) && n > 0)
  if (ids.length === 0) return null

  const usuarios = await prisma.usuario.findMany({
    where: whereEmpresa(empresaId, { id: { in: ids }, activo: true }),
    select: { id: true, nombre: true, rol: true },
  })
  let encontrado: { id: number; nombre: string; rol: string } | null = null
  for (const u of usuarios as Array<{ id: number; nombre: string; rol: string }>) {
    const rolNorm = normalizarRolSistema(u.rol)
    if (!rolNorm || !ROLES_SUPERVISOR.includes(rolNorm)) continue
    const row = rows.find((r: { clave: string }) => r.clave === `${CLAVE_PIN_PREFIX}${u.id}`)
    if (!row?.descripcion) continue
    // se comparan todos (sin cortar) para no filtrar por tiempo cuántos supervisores hay
    const coincide = await bcrypt.compare(pin, row.descripcion)
    if (coincide && !encontrado) encontrado = u
  }
  return encontrado
}

async function intentosFallidosRecientes(usuarioId: number): Promise<number> {
  return prisma.logActividad.count({
    where: {
      modulo: "pos",
      accion: ACCION_PIN_FALLIDO,
      usuarioId,
      createdAt: { gte: new Date(Date.now() - VENTANA_BLOQUEO_MS) },
    },
  })
}

// ─── Auditoría ───────────────────────────────────────────────────────────────

export function ipDe(request: Pick<NextRequest, "headers"> | null | undefined): string | undefined {
  return (
    request?.headers.get("x-forwarded-for")?.split(",")[0].trim() || request?.headers.get("x-real-ip") || undefined
  )
}

/**
 * Registra en `logs_actividad` quién hizo qué. LogActividad no tiene empresaId, por eso el detalle (JSON) incluye
 * empresaId, usuario, rol, monto, descuento% y motivo. Nunca incluye PINs. Un fallo del log no rompe la operación.
 */
export async function registrarAuditoriaPos(p: {
  accion: string
  modulo: "pos" | "caja" | "ventas"
  entidad: string
  entidadId?: number
  auth: Pick<AuthContext, "userId" | "rol" | "empresaId">
  monto?: number
  descuentoPct?: number
  motivo?: string
  extra?: Record<string, unknown>
  ip?: string
}): Promise<boolean> {
  try {
    await prisma.logActividad.create({
      data: {
        accion: p.accion,
        modulo: p.modulo,
        entidad: p.entidad,
        entidadId: p.entidadId,
        usuarioId: p.auth.userId,
        ip: p.ip,
        detalle: JSON.stringify({
          empresaId: p.auth.empresaId,
          usuarioId: p.auth.userId,
          rol: p.auth.rol,
          monto: p.monto,
          descuentoPct: p.descuentoPct,
          motivo: p.motivo,
          ...p.extra,
        }),
      },
    })
    return true
  } catch (error) {
    console.error(`[auditoria-pos] no se pudo registrar ${p.accion}:`, error)
    return false
  }
}

// ─── Control de descuento (server) ───────────────────────────────────────────

/**
 * Aplica el tope de descuento en el servidor. Devuelve `ok` (con el override si hubo autorización de supervisor)
 * o el status/body a responder. Reglas:
 *  - descuento ≤ tope del rol/empresa → pasa.
 *  - descuento > tope sin PIN → 403 DESCUENTO_REQUIERE_SUPERVISOR.
 *  - PIN: solo supervisores (dueno/gerente) activos de la misma empresa, distintos de quien pide, y cuyo propio tope cubra el descuento.
 *  - 5 PINs incorrectos en 15 min por usuario solicitante → 429.
 */
export async function controlarDescuento(params: {
  auth: Pick<AuthContext, "userId" | "rol" | "empresaId">
  descuentoPct: number
  autorizacion?: AutorizacionSupervisor | null
  ip?: string
}): Promise<ResultadoControl> {
  const { auth, descuentoPct } = params
  if (!(descuentoPct > 0)) return { ok: true, override: null }

  if (descuentoPct > 100) {
    return {
      ok: false,
      status: 400,
      body: { error: "El descuento total no puede superar el 100%", codigo: "DESCUENTO_INVALIDO" },
    }
  }

  const tope = await resolverTopeDescuento(auth.empresaId, auth.rol)
  if (descuentoPct <= tope.maxPct + 1e-9) return { ok: true, override: null }

  const base = {
    descuentoSolicitadoPct: descuentoPct,
    descuentoMaxPct: tope.maxPct,
  }

  if (!params.autorizacion?.pin) {
    return {
      ok: false,
      status: 403,
      body: {
        error: `El descuento (${descuentoPct}%) supera tu tope (${tope.maxPct}%). Pedí el PIN de un supervisor.`,
        codigo: "DESCUENTO_REQUIERE_SUPERVISOR",
        requierePin: true,
        ...base,
      },
    }
  }

  const motivo = params.autorizacion.motivo?.trim() ?? ""
  if (motivo.length < 3) {
    return {
      ok: false,
      status: 400,
      body: { error: "Indicá el motivo del descuento autorizado", codigo: "MOTIVO_REQUERIDO", ...base },
    }
  }

  if ((await intentosFallidosRecientes(auth.userId)) >= MAX_INTENTOS_PIN) {
    return {
      ok: false,
      status: 429,
      headers: { "Retry-After": String(Math.ceil(VENTANA_BLOQUEO_MS / 1000)) },
      body: {
        error: "Demasiados intentos de PIN de supervisor. Esperá 15 minutos o pedile al supervisor que cargue la venta.",
        codigo: "PIN_BLOQUEADO",
      },
    }
  }

  const rechazar = async (codigo: string, error: string): Promise<ResultadoControl> => {
    await registrarAuditoriaPos({
      accion: ACCION_PIN_FALLIDO,
      modulo: "pos",
      entidad: "Venta",
      auth,
      descuentoPct,
      motivo,
      ip: params.ip,
      extra: { codigo },
    })
    return { ok: false, status: 403, body: { error, codigo, ...base } }
  }

  const supervisor = await buscarSupervisorPorPin(auth.empresaId, params.autorizacion.pin)
  if (!supervisor) return rechazar("PIN_SUPERVISOR_INVALIDO", "PIN de supervisor inválido")
  if (supervisor.id === auth.userId) {
    return rechazar("AUTORIZACION_PROPIA", "No podés autorizarte un descuento a vos mismo: pedile el PIN a otro supervisor")
  }
  const topeSupervisor = await resolverTopeDescuento(auth.empresaId, supervisor.rol)
  if (descuentoPct > topeSupervisor.maxPct + 1e-9) {
    return rechazar(
      "SUPERVISOR_SIN_TOPE_SUFICIENTE",
      `Ese supervisor puede autorizar hasta ${topeSupervisor.maxPct}%. Pedí el PIN de un supervisor con tope mayor`,
    )
  }

  return {
    ok: true,
    override: {
      solicitanteId: auth.userId,
      solicitanteRol: auth.rol,
      supervisorId: supervisor.id,
      supervisorRol: supervisor.rol,
      supervisorNombre: supervisor.nombre,
      descuentoPct,
      topeSolicitantePct: tope.maxPct,
      motivo,
    },
  }
}

/** Escribe el override en LogActividad (quién pidió, quién autorizó, monto, %, motivo). */
export function registrarOverrideDescuento(p: {
  override: OverrideDescuento
  auth: Pick<AuthContext, "userId" | "rol" | "empresaId">
  facturaId: number
  monto: number
  ip?: string
}) {
  return registrarAuditoriaPos({
    accion: ACCION_OVERRIDE,
    modulo: "pos",
    entidad: "Factura",
    entidadId: p.facturaId,
    auth: p.auth,
    monto: p.monto,
    descuentoPct: p.override.descuentoPct,
    motivo: p.override.motivo,
    ip: p.ip,
    extra: {
      solicitante: { id: p.override.solicitanteId, rol: p.override.solicitanteRol },
      autorizo: { id: p.override.supervisorId, rol: p.override.supervisorRol, nombre: p.override.supervisorNombre },
      topeSolicitantePct: p.override.topeSolicitantePct,
    },
  })
}
