import { prisma } from "@/lib/prisma"
import { encolarWhatsAppNiche } from "@/lib/niche/niche-whatsapp"
import { persistSistemaLog } from "@/lib/ops/sistema-log"

/** Período YYYY-MM del mes en curso */
export function periodoAlquilerActual(ref = new Date()): string {
  const month = String(ref.getMonth() + 1).padStart(2, "0")
  return `${ref.getFullYear()}-${month}`
}

/** Vencimiento del alquiler según día configurado en el contrato */
export function vencimientoAlquilerDesdePeriodo(periodo: string, diaVencimiento: number): Date {
  const [yearStr, monthStr] = periodo.split("-")
  const year = Number(yearStr)
  const month = Number(monthStr)
  if (!year || !month) return new Date()
  const lastDay = new Date(year, month, 0).getDate()
  const day = Math.min(Math.max(diaVencimiento, 1), lastDay)
  return new Date(year, month - 1, day)
}

export type FacturacionAlquilerResult = {
  periodo: string
  generados: number
  omitidos: number
  errores: string[]
}

export async function facturarAlquileresEmpresa(
  empresaId: number,
  periodo = periodoAlquilerActual(),
): Promise<FacturacionAlquilerResult> {
  return facturarAlquileresMensuales(periodo, empresaId)
}

export async function facturarAlquileresMensuales(
  periodo = periodoAlquilerActual(),
  empresaId?: number,
): Promise<FacturacionAlquilerResult> {
  const contratos = await prisma.contratoAlquiler.findMany({
    where: {
      ...(empresaId ? { empresaId } : {}),
      estado: "activo",
      OR: [{ ultimoPeriodoFacturado: null }, { ultimoPeriodoFacturado: { not: periodo } }],
      fechaInicio: { lte: new Date() },
      fechaFin: { gte: new Date() },
    },
    include: {
      propiedad: true,
      inquilino: true,
      empresa: { select: { puntoVenta: true } },
    },
  })

  let generados = 0
  let omitidos = 0
  const errores: string[] = []

  for (const c of contratos) {
    try {
      const monto = Number(c.montoMensual)
      if (monto <= 0) {
        omitidos++
        continue
      }

      const fechaVencimiento = vencimientoAlquilerDesdePeriodo(periodo, c.diaVencimiento)
      const puntoVenta = c.empresa.puntoVenta ?? 1
      const etiqueta = `${c.propiedad.titulo} — Alquiler ${periodo}`

      await prisma.$transaction(async (tx) => {
        const factura = await tx.factura.create({
          data: {
            empresaId: c.empresaId,
            clienteId: c.inquilinoId,
            tipo: "B",
            tipoCbte: 6,
            numero: 0,
            puntoVenta,
            subtotal: monto,
            iva: 0,
            total: monto,
            concepto: 2,
            estado: "interna",
            fechaVtoPago: fechaVencimiento,
            observaciones: `Alquiler ${periodo} — ${c.propiedad.titulo}`,
            lineas: {
              create: [
                {
                  descripcion: etiqueta,
                  cantidad: 1,
                  precioUnitario: monto,
                  porcentajeIva: 0,
                  codigoAfipIva: "3",
                  subtotal: monto,
                  iva: 0,
                  total: monto,
                },
              ],
            },
          },
        })

        await tx.cuentaCobrar.create({
          data: {
            facturaId: factura.id,
            clienteId: c.inquilinoId,
            numeroCuota: 1,
            montoOriginal: monto,
            saldo: monto,
            fechaEmision: new Date(),
            fechaVencimiento,
            estado: "pendiente",
            observaciones: `Alquiler ${periodo} — ${c.propiedad.titulo}`,
          },
        })

        // Convención ERP: saldo < 0 = deuda
        await tx.cliente.update({
          where: { id: c.inquilinoId },
          data: { saldoCuentaCorriente: { decrement: monto } },
        })

        await tx.contratoAlquiler.update({
          where: { id: c.id },
          data: { ultimoPeriodoFacturado: periodo },
        })
      })

      generados++
    } catch (e) {
      omitidos++
      errores.push(
        `Contrato ${c.id}: ${e instanceof Error ? e.message : "error"}`,
      )
    }
  }

  return { periodo, generados, omitidos, errores }
}

export async function alertarContratosPorVencer(dias = 30): Promise<{ alertas: number }> {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const limite = new Date(hoy.getTime() + dias * 86_400_000)

  const contratos = await prisma.contratoAlquiler.findMany({
    where: {
      estado: "activo",
      fechaFin: { gte: hoy, lte: limite },
    },
    include: {
      propiedad: { select: { titulo: true } },
      inquilino: { select: { nombre: true, telefono: true } },
      propietario: { select: { nombre: true, telefono: true } },
    },
  })

  let alertas = 0

  for (const c of contratos) {
    const ya = await prisma.sistemaLog.findFirst({
      where: {
        empresaId: c.empresaId,
        categoria: "inmo.contrato_vence_30",
        mensaje: { contains: String(c.id) },
        createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
      },
    })
    if (ya) continue

    const vence = c.fechaFin.toLocaleDateString("es-AR")
    const msg = `Contrato alquiler ${c.propiedad.titulo} vence el ${vence}.`

    if (c.inquilino.telefono) {
      await encolarWhatsAppNiche({
        empresaId: c.empresaId,
        appSku: "niche.inmo_garantia",
        clienteNombre: c.inquilino.nombre,
        telefono: c.inquilino.telefono,
        concepto: msg,
        mensajeCustom: `Hola ${c.inquilino.nombre}, le avisamos que su contrato de alquiler (${c.propiedad.titulo}) vence el ${vence}. Ante cualquier duda, respondanos por este medio.`,
      })
    }

    if (c.propietario?.telefono) {
      await encolarWhatsAppNiche({
        empresaId: c.empresaId,
        appSku: "niche.inmo_garantia",
        clienteNombre: c.propietario.nombre,
        telefono: c.propietario.telefono,
        concepto: msg,
        mensajeCustom: `Hola ${c.propietario.nombre}, el contrato de alquiler de ${c.propiedad.titulo} vence el ${vence}.`,
      })
    }

    await persistSistemaLog({
      empresaId: c.empresaId,
      severidad: "warn",
      categoria: "inmobiliaria",
      contexto: "inmo.contrato_vence_30",
      mensaje: `Contrato ${c.id} vence ${vence} — ${c.propiedad.titulo}`,
      metadata: { contratoId: c.id, fechaFin: vence, href: "/dashboard/nicho/inmobiliaria" },
    })
    alertas++
  }

  return { alertas }
}

export async function alertarAlquileresImpagos(): Promise<{ avisados: number }> {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)

  const cuentas = await prisma.cuentaCobrar.findMany({
    where: {
      estado: { in: ["pendiente", "vencida", "parcial"] },
      fechaVencimiento: { lt: hoy },
      saldo: { gt: 0 },
      observaciones: { contains: "Alquiler" },
    },
    include: {
      cliente: { select: { id: true, nombre: true, telefono: true, empresaId: true } },
      factura: { select: { total: true, observaciones: true } },
    },
    take: 50,
  })

  let avisados = 0

  for (const cx of cuentas) {
    if (!cx.cliente?.telefono) continue

    const ya = await prisma.sistemaLog.findFirst({
      where: {
        empresaId: cx.cliente.empresaId,
        categoria: "inmo.alquiler_impago",
        mensaje: { contains: String(cx.id) },
        createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
      },
    })
    if (ya) continue

    const montoNum = Number(cx.saldo)
    const monto = montoNum.toLocaleString("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 0,
    })

    const { resolverLinkPagoDeudor } = await import("@/lib/mercadopago/deudor-pago-link")
    const linkPago = await resolverLinkPagoDeudor({
      empresaId: cx.cliente.empresaId,
      clienteId: cx.cliente.id,
      clienteNombre: cx.cliente.nombre,
      monto: montoNum,
      titulo: cx.observaciones ?? "Alquiler pendiente",
      facturaId: cx.facturaId,
      cuentaCobrarId: cx.id,
    })

    const linkLinea = linkPago
      ? ` Pagá online: ${linkPago}`
      : " Ante cualquier duda, respondanos por este medio."

    const ok = await encolarWhatsAppNiche({
      empresaId: cx.cliente.empresaId,
      appSku: "niche.inmo_garantia",
      clienteNombre: cx.cliente.nombre,
      telefono: cx.cliente.telefono,
      concepto: cx.observaciones ?? "Alquiler impago",
      monto: montoNum,
      mensajeCustom: `Hola ${cx.cliente.nombre}, le recordamos que tiene un alquiler pendiente por ${monto}.${linkLinea}`,
    })

    if (ok) {
      avisados++
      await persistSistemaLog({
        empresaId: cx.cliente.empresaId,
        severidad: "info",
        categoria: "inmobiliaria",
        contexto: "inmo.alquiler_impago",
        mensaje: `WA alquiler impago CxC ${cx.id} — ${cx.cliente.nombre}`,
        metadata: { cuentaCobrarId: cx.id },
      })
    }
  }

  return { avisados }
}

/**
 * Calcula el ajuste de canon de alquiler por índice (ICL / IPC / fijo).
 */
export function calcularAjusteAlquiler(
  montoActual: number,
  porcentajeAjuste: number,
): {
  montoAnterior: number
  porcentajeAjuste: number
  montoNuevo: number
  diferencia: number
} {
  const anterior = Math.round((Number(montoActual) || 0) * 100) / 100
  const pct = Number(porcentajeAjuste)
  if (anterior <= 0) throw new Error("Monto actual inválido")
  if (!Number.isFinite(pct) || pct <= 0 || pct > 500) {
    throw new Error("Porcentaje de ajuste inválido (debe ser > 0 y <= 500%)")
  }

  const montoNuevo = Math.round(anterior * (1 + pct / 100))
  return {
    montoAnterior: anterior,
    porcentajeAjuste: pct,
    montoNuevo,
    diferencia: Math.round((montoNuevo - anterior) * 100) / 100,
  }
}

export async function aplicarAjusteContratoAlquiler(
  empresaId: number,
  contratoId: number,
  input: {
    indice: "ICL" | "IPC" | "FIJO"
    porcentajeAjuste: number
    motivo?: string
  },
) {
  const contrato = await prisma.contratoAlquiler.findFirst({
    where: { id: contratoId, empresaId, estado: "activo" },
  })
  if (!contrato) throw new Error("Contrato activo no encontrado")

  const calc = calcularAjusteAlquiler(Number(contrato.montoMensual), input.porcentajeAjuste)
  const fechaIso = new Date().toISOString().slice(0, 10)
  const notaAjuste = `[Ajuste ${input.indice} +${calc.porcentajeAjuste}% (${fechaIso}): ${calc.montoAnterior} -> ${calc.montoNuevo}${input.motivo ? ` · ${input.motivo}` : ""}]`
  const nuevasObs = [contrato.observaciones, notaAjuste].filter(Boolean).join(" ")

  await prisma.contratoAlquiler.updateMany({
    where: { id: contratoId, empresaId },
    data: {
      montoMensual: calc.montoNuevo,
      observaciones: nuevasObs,
    },
  })

  await persistSistemaLog({
    empresaId,
    severidad: "info",
    categoria: "inmobiliaria",
    contexto: "inmo.ajuste_alquiler",
    mensaje: `Ajuste ${input.indice} contrato #${contratoId}: ${calc.montoAnterior} -> ${calc.montoNuevo}`,
    metadata: { contratoId, ...calc, indice: input.indice },
  })

  return {
    contratoId,
    indice: input.indice,
    ...calc,
  }
}