import { prisma } from "@/lib/prisma"
import { parseReferenciaAcademy } from "@/lib/academy/external-ref"

export type ActivacionOk = {
  ok: true
  idempotent: boolean
  matriculaId: number
  empresaId: number
  estado: string
  cuotasPagas: number
  cuotasTotales: number
  referidoCodigo: string | null
  comisionAcreditada: number
  listoParaFacturaArca: boolean
}

export type ActivacionError = { ok: false; error: string }

function redondear(valor: number): number {
  return Math.round(valor * 100) / 100
}

function comisionDeCuota(montoTotal: number, cuotasTotales: number, pct: number, referido: string | null): number {
  if (!referido || cuotasTotales <= 0 || pct <= 0) return 0
  return redondear((montoTotal / cuotasTotales) * (pct / 100))
}

/**
 * Acredita un pago `ACAD_{empresaId}_{matriculaId}`.
 * El mismo `paymentId` no suma otra cuota ni otra comisión.
 * Listo para factura ARCA cuando la moneda es ARS y la matrícula queda activa: no emite el comprobante acá.
 */
export async function activarMatriculaPorPago(input: {
  externalReference: string
  paymentId: string
  provider: "mercadopago" | "stripe" | "manual"
  monto?: number
}): Promise<ActivacionOk | ActivacionError> {
  const ref = parseReferenciaAcademy(input.externalReference)
  if (!ref) return { ok: false, error: "Referencia de academia inválida" }
  const paymentId = input.paymentId.trim()
  if (!paymentId) return { ok: false, error: "Falta el id de pago" }

  return prisma.$transaction(async (tx) => {
    const matricula = await tx.academyMatricula.findFirst({
      where: { id: ref.matriculaId, empresaId: ref.empresaId },
      include: { curso: { select: { comisionAfiliadoPct: true } } },
    })
    if (!matricula) return { ok: false, error: "Matrícula no encontrada" }

    const pct = Number(matricula.curso.comisionAfiliadoPct)
    const montoTotal = Number(matricula.montoTotal)
    const comision = comisionDeCuota(montoTotal, matricula.cuotasTotales, pct, matricula.referidoCodigo)

    if (matricula.externalPaymentId === paymentId) {
      return {
        ok: true,
        idempotent: true,
        matriculaId: matricula.id,
        empresaId: matricula.empresaId,
        estado: matricula.estado,
        cuotasPagas: matricula.cuotasPagas,
        cuotasTotales: matricula.cuotasTotales,
        referidoCodigo: matricula.referidoCodigo,
        comisionAcreditada: 0,
        listoParaFacturaArca: false,
      }
    }

    const cuotasPagas = Math.min(matricula.cuotasTotales, matricula.cuotasPagas + 1)
    const updated = await tx.academyMatricula.update({
      where: { id: matricula.id },
      data: {
        estado: "activa",
        cuotasPagas,
        externalPaymentId: paymentId,
        paymentProvider: input.provider,
      },
    })

    return {
      ok: true,
      idempotent: false,
      matriculaId: updated.id,
      empresaId: updated.empresaId,
      estado: updated.estado,
      cuotasPagas: updated.cuotasPagas,
      cuotasTotales: updated.cuotasTotales,
      referidoCodigo: updated.referidoCodigo,
      comisionAcreditada: cuotasPagas > matricula.cuotasPagas ? comision : 0,
      listoParaFacturaArca: updated.moneda === "ARS" && updated.estado === "activa",
    }
  })
}
