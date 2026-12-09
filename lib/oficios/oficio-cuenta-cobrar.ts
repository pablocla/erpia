/**
 * CuentaCobrar del saldo de un OficioTrabajo (G-06, sin schema nuevo).
 *
 * Vínculo: `OficioTrabajo.cuentaCorrienteId` (campo que ya existía y nadie usaba) guarda el id de la
 * `CuentaCobrar` del saldo. La CC se identifica además por `observaciones = "OFICIO:{trabajoId}|…"`.
 * `CuentaCobrar` no tiene `empresaId`: se scopea SIEMPRE por `cliente: { empresaId }`.
 *
 * - Se crea al aprobar el presupuesto (o al pagar la seña, o al pasar a CONFIRMADO/EN_CURSO por el dueño)
 *   solo si el trabajo tiene `clienteId` (del tenant) y hay saldo > 0.
 * - Idempotente: la creación "reclama" el vínculo con `updateMany({ cuentaCorrienteId: null })`; si otra
 *   aprobación ganó, se borra la CC recién creada. Re-aprobar solo re-sincroniza el monto si la CC está intacta.
 * - Al confirmar el saldo se liquida (montoPagado = montoOriginal, saldo 0, estado "pagada") dentro de la misma
 *   transacción y detrás del gate `saldoPagado false→true` (lo hace el llamador con updateMany condicional).
 * - Todo se hace con el cliente de la transacción del llamador.
 */
import type { Prisma } from "@prisma/client"

export type OficioCcTx = Pick<Prisma.TransactionClient, "cuentaCobrar" | "cliente" | "oficioTrabajo">

export interface TrabajoParaCc {
  id: string
  empresaId: number
  clienteId?: number | null
  montoAcordado?: unknown
  porcentajeSena?: number | null
  cuentaCorrienteId?: number | null
  saldoPagado?: boolean | null
  numero?: number | null
  fechaPactada?: Date | null
}

export type AsegurarCcResult = {
  accion: "creada" | "sincronizada" | "sin_cambios" | "omitida"
  cuentaCobrarId?: number
  motivo?: "sin_cliente" | "saldo_pagado" | "sin_saldo" | "cliente_ajeno"
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Mismo cálculo que `pagar-saldo`: saldo = acordado − round(acordado × %seña). */
export function calcularSaldoOficio(montoAcordado: unknown, porcentajeSena: number | null | undefined): number {
  const total = Number(montoAcordado ?? 0)
  if (!Number.isFinite(total) || total <= 0) return 0
  const sena = Math.round((total * (porcentajeSena || 30)) / 100)
  return Math.max(0, round2(total - sena))
}

function vencimiento(fechaPactada: Date | null | undefined): Date {
  const hoy = new Date()
  if (fechaPactada && fechaPactada.getTime() > hoy.getTime()) return fechaPactada
  return new Date(hoy.getTime() + 30 * 24 * 60 * 60 * 1000)
}

/** Crea (una sola vez) o re-sincroniza la CC del saldo del trabajo. No hace nada sin cliente del tenant. */
export async function asegurarCuentaCobrarOficio(tx: OficioCcTx, t: TrabajoParaCc): Promise<AsegurarCcResult> {
  if (t.clienteId == null) return { accion: "omitida", motivo: "sin_cliente" }
  if (t.saldoPagado) return { accion: "omitida", motivo: "saldo_pagado" }

  const saldo = calcularSaldoOficio(t.montoAcordado, t.porcentajeSena)
  if (saldo <= 0) return { accion: "omitida", motivo: "sin_saldo" }

  // El cliente tiene que ser de la empresa del trabajo (nunca se crea CC sobre un cliente ajeno)
  const cliente = await tx.cliente.findFirst({ where: { id: t.clienteId, empresaId: t.empresaId }, select: { id: true } })
  if (!cliente) return { accion: "omitida", motivo: "cliente_ajeno" }

  if (t.cuentaCorrienteId != null) {
    // Re-aprobación: solo se ajusta si la CC sigue intacta (sin pagos) y es de un cliente de este tenant
    const r = await tx.cuentaCobrar.updateMany({
      where: { id: t.cuentaCorrienteId, cliente: { empresaId: t.empresaId }, estado: "pendiente", montoPagado: 0 },
      data: { montoOriginal: saldo, saldo },
    })
    return { accion: r.count > 0 ? "sincronizada" : "sin_cambios", cuentaCobrarId: t.cuentaCorrienteId }
  }

  const hoy = new Date()
  const cc = await tx.cuentaCobrar.create({
    data: {
      clienteId: cliente.id,
      numeroCuota: 1,
      montoOriginal: saldo,
      montoPagado: 0,
      saldo,
      fechaEmision: hoy,
      fechaVencimiento: vencimiento(t.fechaPactada),
      estado: "pendiente",
      observaciones: `OFICIO:${t.id}|Saldo trabajo${t.numero != null ? ` #${t.numero}` : ""}`,
    },
  })

  // Reclamo atómico del vínculo: solo una aprobación se queda con la CC
  const claim = await tx.oficioTrabajo.updateMany({
    where: { id: t.id, empresaId: t.empresaId, cuentaCorrienteId: null },
    data: { cuentaCorrienteId: cc.id },
  })
  if (claim.count === 0) {
    await tx.cuentaCobrar.delete({ where: { id: cc.id } })
    return { accion: "sin_cambios" }
  }
  return { accion: "creada", cuentaCobrarId: cc.id }
}

/**
 * Liquida la CC del saldo. Llamar SOLO después de ganar el gate `saldoPagado false→true`.
 * No toca CC de otra empresa (scope por cliente.empresaId) ni una CC ya pagada.
 */
export async function liquidarCuentaCobrarOficio(
  tx: OficioCcTx,
  t: { id: string; empresaId: number; cuentaCorrienteId?: number | null },
): Promise<{ liquidada: boolean; cuentaCobrarId?: number }> {
  if (t.cuentaCorrienteId == null) return { liquidada: false }
  const cc = await tx.cuentaCobrar.findFirst({
    where: { id: t.cuentaCorrienteId, cliente: { empresaId: t.empresaId } },
    select: { id: true, montoOriginal: true, estado: true },
  })
  if (!cc || cc.estado === "pagada") return { liquidada: false }

  const r = await tx.cuentaCobrar.updateMany({
    where: { id: cc.id, cliente: { empresaId: t.empresaId }, estado: { not: "pagada" } },
    data: { montoPagado: cc.montoOriginal, saldo: 0, estado: "pagada" },
  })
  return { liquidada: r.count > 0, cuentaCobrarId: cc.id }
}
