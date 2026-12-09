/**
 * Pagos Service — Órdenes de Pago con retenciones aplicadas y asiento contable
 *
 * Flujo: seleccionar CP → calcular retenciones a aplicar al proveedor (IVA RG 2854,
 *        Ganancias RG 830, IIBB jurisdiccional) → crear OrdenPago con retenciones →
 *        crear registros RetencionSICORE → generar asiento contable → emit ORDEN_PAGO_EMITIDA
 *
 * Retenciones aplicadas: nosotros (agente de retención) retenemos impuestos del pago
 * al proveedor. Contablemente son un pasivo (debemos depositarlas ante AFIP/ARBA).
 *
 * Asiento:
 *   DEBE  Proveedores               (montoTotal)
 *   HABER Banco / Caja              (netoPagado)
 *   HABER Ret. IVA a depositar      (retencionIVA)
 *   HABER Ret. Ganancias a depositar(retencionGanancias)
 *   HABER Ret. IIBB a depositar     (retencionIIBB)
 */

import { prisma } from "@/lib/prisma"
import { assertCuentaBancoEmpresa, assertProveedorEmpresa, TenantViolationError } from "@/lib/auth/tenant-validate"
import { siguienteNumeroAsiento } from "@/lib/numeracion/asiento-numero"
import { siguienteNumeroOrdenPago } from "@/lib/numeracion/documento-numero"
import { eventBus } from "@/lib/events/event-bus"
import { getCuentaLabel } from "@/lib/config/parametro-service"
import { resolveCuentaPago } from "@/lib/contabilidad/medio-pago-cuentas"
import { periodoFiscalService } from "@/lib/contabilidad/periodo-fiscal-service"
import { chequeService, type ChequeInput } from "@/lib/cheques/cheque-service"
import { buildMovimientosConCentro } from "@/lib/contabilidad/movimiento-builder"
import { calcularRetencionesPago } from "@/lib/impuestos/retencion-calculo-service"
import { normalizarMediosPago, type MedioPagoLinea } from "@/lib/tesoreria/medios-pago-utils"
import type { OrdenPagoEmitidaPayload } from "@/lib/events/types"

export interface PagoInput {
  proveedorId: number
  empresaId: number
  items: { cuentaPagarId: number; monto: number }[]
  medioPago?: "transferencia" | "cheque" | "efectivo" | "tarjeta"
  medios?: MedioPagoLinea[]
  fecha?: Date
  observaciones?: string
  calcularRetencionesAuto?: boolean
  jurisdiccionIIBB?: string
  cheque?: ChequeInput
  chequesTercerosIds?: number[]
  retenciones?: {
    retencionIVA?: number
    retencionGanancias?: number
    retencionIIBB?: number
  }
}

export class PagosService {
  async listarOrdenesPago(input: {
    empresaId: number
    proveedorId?: number
    desde?: Date
    hasta?: Date
    skip?: number
    take?: number
  }) {
    const { empresaId, proveedorId, desde, hasta, skip = 0, take = 50 } = input

    const where: Record<string, unknown> = {
      proveedor: { empresaId },
      ...(proveedorId ? { proveedorId } : {}),
    }

    if (desde || hasta) {
      where.fecha = {
        ...(desde ? { gte: desde } : {}),
        ...(hasta ? { lte: hasta } : {}),
      }
    }

    const [data, total] = await Promise.all([
      prisma.ordenPago.findMany({
        where,
        include: {
          proveedor: { select: { id: true, nombre: true, cuit: true } },
          items: { select: { cuentaPagarId: true, montoPagado: true } },
        },
        orderBy: { fecha: "desc" },
        skip,
        take,
      }),
      prisma.ordenPago.count({ where }),
    ])

    return {
      data: data.map((op: any) => ({
        ...op,
        montoTotal: Number(op.montoTotal),
        totalRetenciones: Number(op.totalRetenciones),
        netoPagado: Number(op.netoPagado),
        items: op.items.map((item: any) => ({
          ...item,
          montoPagado: Number(item.montoPagado),
        })),
      })),
      total,
      skip,
      take,
    }
  }

  async registrarPago(input: PagoInput) {
    const {
      proveedorId,
      empresaId,
      items,
      medioPago,
      medios: mediosInput,
      fecha,
      observaciones,
      retenciones,
      cheque,
      chequesTercerosIds,
      calcularRetencionesAuto,
      jurisdiccionIIBB,
    } = input
    const fechaOp = fecha ?? new Date()

    // Multi-tenant: el proveedor y TODAS las CxP deben ser de `empresaId` (CxP se filtra por `proveedor: { empresaId }`).
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("Debe indicar al menos una cuenta a pagar")
    }
    for (const i of items) {
      if (!Number.isFinite(i.monto) || i.monto <= 0) throw new Error("El monto de cada ítem debe ser mayor a 0")
    }
    const proveedor = await assertProveedorEmpresa(proveedorId, empresaId)

    await periodoFiscalService.validarPeriodoAbierto(fechaOp, empresaId)

    const montoTotal = items.reduce((acc, i) => acc + i.monto, 0)

    let retencionIVA = retenciones?.retencionIVA ?? 0
    let retencionGanancias = retenciones?.retencionGanancias ?? 0
    let retencionIIBB = retenciones?.retencionIIBB ?? 0

    const sinRetencionesManuales =
      retencionIVA === 0 && retencionGanancias === 0 && retencionIIBB === 0

    if (calcularRetencionesAuto || sinRetencionesManuales) {
      const calc = await calcularRetencionesPago({
        empresaId,
        proveedorId,
        montoBase: montoTotal,
        jurisdiccion: jurisdiccionIIBB,
      })
      if (calc.aplicadas && (calcularRetencionesAuto || sinRetencionesManuales)) {
        retencionIVA = calc.retencionIVA
        retencionGanancias = calc.retencionGanancias
        retencionIIBB = calc.retencionIIBB
      }
    }

    const totalRetenciones = retencionIVA + retencionGanancias + retencionIIBB
    const netoPagado = montoTotal - totalRetenciones

    const medios = normalizarMediosPago({
      medioPago,
      medios: mediosInput,
      montoNeto: netoPagado,
    })

    const medioPrincipal = medios[0]?.tipo ?? medioPago ?? "transferencia"
    const usaCheque = medios.some((m) => m.tipo === "cheque")
    if (usaCheque && !cheque?.numero) {
      throw new Error("Datos del cheque propio requeridos (número, fechas, cuenta emisora)")
    }
    if (usaCheque && !cheque?.cuentaEmisorId) {
      throw new Error("Cuenta bancaria emisora requerida para cheque propio")
    }
    if (usaCheque && cheque?.cuentaEmisorId) {
      // La cuenta emisora viene del body: debe ser de la empresa (antes se guardaba cualquier id).
      await assertCuentaBancoEmpresa(cheque.cuentaEmisorId, empresaId)
    }

    if (netoPagado < 0) {
      throw new Error("Las retenciones superan el monto total a pagar")
    }

    // Validate all CP exist (de ESTE proveedor y de ESTA empresa) and have sufficient balance.
    // Se suma por CxP para que repetir una cuenta en `items` no permita pagar más que el saldo.
    const montoPorCp = new Map<number, number>()
    for (const item of items) {
      montoPorCp.set(item.cuentaPagarId, Math.round(((montoPorCp.get(item.cuentaPagarId) ?? 0) + item.monto) * 100) / 100)
    }
    for (const [cuentaPagarId, monto] of montoPorCp) {
      const cp = await prisma.cuentaPagar.findFirst({
        where: { id: cuentaPagarId, proveedorId, proveedor: { empresaId } },
      })
      if (!cp) throw new TenantViolationError(`CuentaPagar ${cuentaPagarId} no encontrada`)
      if (Number(cp.saldo) < monto) {
        throw new Error(`Monto $${monto} excede saldo $${cp.saldo} en CP #${cuentaPagarId}`)
      }
    }

    // El número de OP se toma DENTRO de la transacción (secuencia por empresa, OP-E{empresaId}-NNNNNN).
    let numero = ""

    const fechaPago = fechaOp

    const result = await prisma.$transaction(async (tx) => {
      numero = await siguienteNumeroOrdenPago(tx, empresaId)
      // 1. Create OrdenPago with retenciones
      const op = await tx.ordenPago.create({
        data: {
          numero,
          fecha: fechaPago,
          montoTotal,
          medioPago: medioPrincipal,
          retencionIVA,
          retencionGanancias,
          retencionIIBB,
          totalRetenciones,
          netoPagado,
          observaciones,
          proveedorId,
          items: {
            create: items.map((i) => ({
              montoPagado: i.monto,
              cuentaPagarId: i.cuentaPagarId,
            })),
          },
          mediosPago: {
            create: medios.map((m) => ({
              tipo: m.tipo,
              monto: m.monto,
              referencia: m.referencia,
            })),
          },
        },
      })

      // Endosar cheques de terceros seleccionados
      if (chequesTercerosIds && chequesTercerosIds.length > 0) {
        for (const chequeId of chequesTercerosIds) {
          await chequeService.endosarChequeTercero(chequeId, op.id, proveedorId, empresaId, tx)
        }
      }

      // 2. Create SICORE retention records for each applicable tax
      // Link to RegimenRetencion maestro when available
      if (retencionIVA > 0) {
        const regimen = await tx.regimenRetencion.findFirst({ where: { empresaId, codigoSicore: "767", activo: true } })
        await tx.retencionSICORE.create({
          data: {
            tipo: "IVA",
            codigoSicore: "767",  // RG 2854 — Retención IVA
            base: montoTotal,
            alicuota: montoTotal > 0 ? (retencionIVA / montoTotal) * 100 : 0,
            monto: retencionIVA,
            fechaRetencion: fechaPago,
            proveedorId,
            ordenPagoId: op.id,
            regimenRetencionId: regimen?.id,
          },
        })
      }
      if (retencionGanancias > 0) {
        const regimen = await tx.regimenRetencion.findFirst({ where: { empresaId, codigoSicore: "217", activo: true } })
        await tx.retencionSICORE.create({
          data: {
            tipo: "ganancias",
            codigoSicore: "217",  // RG 830 — Retención Ganancias
            base: montoTotal,
            alicuota: montoTotal > 0 ? (retencionGanancias / montoTotal) * 100 : 0,
            monto: retencionGanancias,
            fechaRetencion: fechaPago,
            proveedorId,
            ordenPagoId: op.id,
            regimenRetencionId: regimen?.id,
          },
        })
      }

      // 3. Update each CuentaPagar
      for (const item of items) {
        const cpWhere = { id: item.cuentaPagarId, proveedorId, proveedor: { empresaId } }
        const cp = await tx.cuentaPagar.findFirst({ where: cpWhere })
        if (!cp) throw new TenantViolationError(`CuentaPagar ${item.cuentaPagarId} no encontrada`)
        if (Number(cp.saldo) < item.monto) {
          throw new Error(`Monto $${item.monto} excede saldo $${cp.saldo} en CP #${item.cuentaPagarId}`)
        }
        const nuevoSaldo = Math.round((Number(cp.saldo) - item.monto) * 100) / 100
        const nuevoPagado = Math.round((Number(cp.montoPagado) + item.monto) * 100) / 100
        // Escritura scoped por empresa + bloqueo optimista sobre el saldo leído.
        const upd = await tx.cuentaPagar.updateMany({
          where: { ...cpWhere, saldo: cp.saldo },
          data: {
            montoPagado: nuevoPagado,
            saldo: Math.max(0, nuevoSaldo),
            estado: nuevoSaldo <= 0 ? "pagada" : "parcial",
          },
        })
        if (upd.count === 0) {
          throw new Error(`La cuenta a pagar #${item.cuentaPagarId} cambió durante el pago; reintentá`)
        }
      }

      // 4. Generate accounting entry
      // Antes: findFirst sin empresaId (máximo GLOBAL, mezclaba correlativos entre empresas)
      const numeroAsiento = await siguienteNumeroAsiento(tx, empresaId)

      const [ctaProveedores, ctaRetIVADep, ctaRetGanDep, ctaRetIIBBDep] = await Promise.all([
        getCuentaLabel(empresaId, "pago", "proveedores", "2.1", "Proveedores"),
        getCuentaLabel(empresaId, "pago", "ret_iva_depositar", "2.4.1", "Retenciones IVA a Depositar"),
        getCuentaLabel(empresaId, "pago", "ret_gan_depositar", "2.4.2", "Retenciones Ganancias a Depositar"),
        getCuentaLabel(empresaId, "pago", "ret_iibb_depositar", "2.4.3", "Retenciones IIBB a Depositar"),
      ])

      const movimientoInputs: { cuentaLabel: string; debe: number; haber: number }[] = [
        { cuentaLabel: ctaProveedores, debe: montoTotal, haber: 0 },
      ]

      for (const medio of medios) {
        if (medio.monto <= 0) continue
        const cta = await resolveCuentaPago(empresaId, medio.tipo)
        movimientoInputs.push({ cuentaLabel: cta, debe: 0, haber: medio.monto })
      }

      if (retencionIVA > 0) movimientoInputs.push({ cuentaLabel: ctaRetIVADep, debe: 0, haber: retencionIVA })
      if (retencionGanancias > 0) movimientoInputs.push({ cuentaLabel: ctaRetGanDep, debe: 0, haber: retencionGanancias })
      if (retencionIIBB > 0) movimientoInputs.push({ cuentaLabel: ctaRetIIBBDep, debe: 0, haber: retencionIIBB })

      await tx.asientoContable.create({
        data: {
          fecha: fechaPago,
          numero: numeroAsiento,
          descripcion: `Pago OP ${numero} - Proveedor: ${proveedor?.nombre ?? proveedorId}`,
          tipo: "pago",
          tipoAsientoId: (await tx.tipoAsiento.findFirst({ where: { empresaId, codigo: "PAGO", activo: true } }))?.id,
          empresaId,
          movimientos: { create: await buildMovimientosConCentro(empresaId, movimientoInputs) },
        },
      })

      if (usaCheque && cheque) {
        const montoCheque = medios.find((m) => m.tipo === "cheque")?.monto ?? netoPagado
        await chequeService.crearDesdePago(tx, {
          ordenPagoId: op.id,
          proveedorId,
          cheque,
          montoDefault: montoCheque,
        })
      }

      return op
    })

    // 5. Emit domain event
    await eventBus.emit<OrdenPagoEmitidaPayload>({
      type: "ORDEN_PAGO_EMITIDA",
      payload: {
        ordenPagoId: result.id,
        proveedorId,
        montoTotal,
        medioPago: medioPrincipal,
        cuentasPagarIds: items.map((i) => i.cuentaPagarId),
      },
      timestamp: new Date(),
    })

    return {
      ordenPagoId: result.id,
      ordenPagoNumero: numero,
      montoTotal,
      totalRetenciones,
      netoPagado,
    }
  }

  /**
   * Export SICORE retention records for a given period.
   * Returns data ready for SICORE flat-file generation.
   */
  async obtenerRetencionesSICORE(empresaId: number, desde: Date, hasta: Date) {
    return prisma.retencionSICORE.findMany({
      where: {
        // RetencionSICORE no tiene empresaId: se acota por relación (antes devolvía las retenciones de TODAS las empresas).
        OR: [
          { proveedor: { empresaId } },
          { ordenPago: { proveedor: { empresaId } } },
          { compra: { empresaId } },
        ],
        fechaRetencion: { gte: desde, lte: hasta },
      },
      include: {
        proveedor: { select: { nombre: true, cuit: true } },
        ordenPago: { select: { numero: true } },
      },
      orderBy: { fechaRetencion: "asc" },
    })
  }
}

export const pagosService = new PagosService()
