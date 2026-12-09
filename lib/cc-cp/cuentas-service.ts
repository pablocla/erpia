/**
 * Cuentas a Cobrar / Cuentas a Pagar — Service
 *
 * Generates CC/CP records from invoices/purchases.
 * Provides aging reports (30/60/90/+90).
 * Handles payment application (Recibo → CC, OrdenPago → CP).
 */

import { prisma } from "@/lib/prisma"
import { siguienteNumeroRecibo, siguienteNumeroOrdenPago } from "@/lib/numeracion/documento-numero"
import { eventBus } from "@/lib/events/event-bus"
import type { FacturaEmitidaPayload, CompraRegistradaPayload, NCEmitidaPayload } from "@/lib/events/types"

export class CuentasService {
  // ─── CUENTAS A COBRAR ───────────────────────────────────────────────────────

  /**
   * Generate CuentaCobrar records from an invoice.
   * Uses condicionPago to split into installments if needed.
   *
   * @param options.forzarCuenta — también generar CC en "contado" (facturas recurrentes / servicios).
   * @param options.diasVencimiento — vencimiento en días cuando se fuerza una cuota (default 0 = cobrable ya).
   */
  async generarCCPorFactura(
    facturaId: number,
    options?: { forzarCuenta?: boolean; diasVencimiento?: number },
  ): Promise<number[]> {
    const factura = await prisma.factura.findUnique({
      where: { id: facturaId },
      include: { condicionPago: true },
    })
    if (!factura) return []

    const yaExiste = await prisma.cuentaCobrar.count({ where: { facturaId } })
    if (yaExiste > 0) return []

    const cuotas = factura.condicionPago?.cuotas ?? 1
    let diasBase = factura.condicionPago?.diasVencimiento ?? 0
    const diasAdic = (factura.condicionPago?.diasAdicionales as number[] | null) ?? []

    // Contado → no generar CC, salvo forzar (recurrente / crédito implícito)
    if (cuotas === 1 && diasBase === 0) {
      if (!options?.forzarCuenta) return []
      diasBase = options.diasVencimiento ?? 0
    }

    const montoCuota = Math.round((Number(factura.total) / cuotas) * 100) / 100
    const fechaBase = factura.createdAt
    const ids: number[] = []

    for (let i = 0; i < cuotas; i++) {
      const dias = i === 0 ? diasBase : (diasAdic[i - 1] ?? diasBase * (i + 1))
      const vencimiento = new Date(fechaBase)
      vencimiento.setDate(vencimiento.getDate() + dias)

      // Adjusto última cuota para evitar diferencia de redondeo
      const monto = i === cuotas - 1
        ? Number(factura.total) - montoCuota * (cuotas - 1)
        : montoCuota

      const cc = await prisma.cuentaCobrar.create({
        data: {
          facturaId: factura.id,
          clienteId: factura.clienteId,
          numeroCuota: i + 1,
          montoOriginal: monto,
          saldo: monto,
          fechaEmision: fechaBase,
          fechaVencimiento: vencimiento,
          estado: "pendiente",
          observaciones: options?.forzarCuenta ? "Generada por facturación recurrente / forzada" : undefined,
        },
      })
      ids.push(cc.id)
    }
    return ids
  }

  /**
   * Apply a payment (Recibo) to one or more CuentaCobrar records.
   */
  async aplicarRecibo(clienteId: number, items: { cuentaCobrarId: number; monto: number }[]): Promise<number> {
    const montoTotal = items.reduce((acc, i) => acc + i.monto, 0)

    // Número por empresa (REC-E{empresaId}-NNNNNN) dentro de la tx. Antes: max(numero) sin empresa en
    // un formato de 8 dígitos que colisionaba entre empresas contra el @unique global.
    const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } })
    const empresaId = cliente?.empresaId
    if (!empresaId) throw new Error("Cliente no encontrado")

    const recibo = await prisma.$transaction(async (tx) => {
      const numero = await siguienteNumeroRecibo(tx, empresaId)
      return tx.recibo.create({
        data: {
          numero,
          fecha: new Date(),
          montoTotal,
          clienteId,
          items: {
            create: items.map((i) => ({
              cuentaCobrarId: i.cuentaCobrarId,
              montoPagado: i.monto,
            })),
          },
        },
      })
    })

    // Update each CC
    for (const item of items) {
      const cc = await prisma.cuentaCobrar.findUnique({ where: { id: item.cuentaCobrarId } })
      if (!cc) continue

      const nuevoSaldo = Number(cc.saldo) - item.monto
      const nuevoPagado = Number(cc.montoPagado) + item.monto

      await prisma.cuentaCobrar.update({
        where: { id: item.cuentaCobrarId },
        data: {
          montoPagado: nuevoPagado,
          saldo: Math.max(0, nuevoSaldo),
          estado: nuevoSaldo <= 0 ? "pagada" : "parcial",
        },
      })
    }

    // Cobranza-as-a-service: fee % sobre lo recuperado
    if (empresaId) {
      void import("@/lib/cobranza/as-a-service")
        .then(({ registrarFeePorCobroRecuperado }) =>
          registrarFeePorCobroRecuperado({
            empresaId,
            montoRecuperado: montoTotal,
            reciboId: recibo.id,
          }),
        )
        .catch((err) => console.warn("[cobranza-aas] fee:", err))
    }

    return recibo.id
  }

  /**
   * Aging report for CC: current / 30 / 60 / 90 / +90 days.
   */
  async agingCC(clienteId?: number) {
    const where: any = { estado: { in: ["pendiente", "parcial", "vencida"] } }
    if (clienteId) where.clienteId = clienteId

    const cuentas = await prisma.cuentaCobrar.findMany({
      where,
      include: { cliente: { select: { id: true, nombre: true, cuit: true } } },
      orderBy: { fechaVencimiento: "asc" },
    })

    const hoy = new Date()
    const buckets = { corriente: 0, d30: 0, d60: 0, d90: 0, mas90: 0 }
    const detalle: any[] = []

    for (const cc of cuentas) {
      const saldo = Number(cc.saldo)
      const diasVencido = Math.floor((hoy.getTime() - new Date(cc.fechaVencimiento).getTime()) / 86400000)

      if (diasVencido <= 0) buckets.corriente += saldo
      else if (diasVencido <= 30) buckets.d30 += saldo
      else if (diasVencido <= 60) buckets.d60 += saldo
      else if (diasVencido <= 90) buckets.d90 += saldo
      else buckets.mas90 += saldo

      // Mark as vencida if overdue
      if (diasVencido > 0 && cc.estado === "pendiente") {
        await prisma.cuentaCobrar.update({ where: { id: cc.id }, data: { estado: "vencida" } })
      }

      detalle.push({
        id: cc.id,
        cliente: cc.cliente,
        facturaId: cc.facturaId,
        cuota: cc.numeroCuota,
        montoOriginal: Number(cc.montoOriginal),
        saldo,
        fechaVencimiento: cc.fechaVencimiento,
        diasVencido: Math.max(0, diasVencido),
      })
    }

    return { buckets, total: Object.values(buckets).reduce((a, b) => a + b, 0), detalle }
  }

  // ─── CUENTAS A PAGAR ───────────────────────────────────────────────────────

  /**
   * Generate CuentaPagar records from a purchase.
   */
  async generarCPPorCompra(compraId: number): Promise<void> {
    const compra = await prisma.compra.findUnique({
      where: { id: compraId },
      include: { condicionPago: true },
    })
    if (!compra) return

    const cuotas = compra.condicionPago?.cuotas ?? 1
    const diasBase = compra.condicionPago?.diasVencimiento ?? 0
    const diasAdic = (compra.condicionPago?.diasAdicionales as number[] | null) ?? []

    if (cuotas === 1 && diasBase === 0) return

    const montoCuota = Math.round((Number(compra.total) / cuotas) * 100) / 100
    const fechaBase = compra.fecha

    for (let i = 0; i < cuotas; i++) {
      const dias = i === 0 ? diasBase : (diasAdic[i - 1] ?? diasBase * (i + 1))
      const vencimiento = new Date(fechaBase)
      vencimiento.setDate(vencimiento.getDate() + dias)

      const monto = i === cuotas - 1
        ? Number(compra.total) - montoCuota * (cuotas - 1)
        : montoCuota

      await prisma.cuentaPagar.create({
        data: {
          compraId: compra.id,
          proveedorId: compra.proveedorId,
          numeroCuota: i + 1,
          montoOriginal: monto,
          saldo: monto,
          fechaEmision: fechaBase,
          fechaVencimiento: vencimiento,
        },
      })
    }
  }

  /**
   * Apply payment (OrdenPago) to one or more CuentaPagar records.
   */
  async aplicarOrdenPago(proveedorId: number, items: { cuentaPagarId: number; monto: number }[]): Promise<number> {
    const montoTotal = items.reduce((acc, i) => acc + i.monto, 0)

    const proveedor = await prisma.proveedor.findUnique({ where: { id: proveedorId }, select: { empresaId: true } })
    const empresaId = proveedor?.empresaId
    if (!empresaId) throw new Error("Proveedor no encontrado")

    const op = await prisma.$transaction(async (tx) => {
      const numero = await siguienteNumeroOrdenPago(tx, empresaId)
      return tx.ordenPago.create({
        data: {
          numero,
          fecha: new Date(),
          montoTotal,
          proveedorId,
          items: {
            create: items.map((i) => ({
              cuentaPagarId: i.cuentaPagarId,
              montoPagado: i.monto,
            })),
          },
        },
      })
    })

    for (const item of items) {
      const cp = await prisma.cuentaPagar.findUnique({ where: { id: item.cuentaPagarId } })
      if (!cp) continue

      const nuevoSaldo = Number(cp.saldo) - item.monto
      const nuevoPagado = Number(cp.montoPagado) + item.monto

      await prisma.cuentaPagar.update({
        where: { id: item.cuentaPagarId },
        data: {
          montoPagado: nuevoPagado,
          saldo: Math.max(0, nuevoSaldo),
          estado: nuevoSaldo <= 0 ? "pagada" : "parcial",
        },
      })
    }

    return op.id
  }

  /**
   * Aging report for CP.
   */
  async agingCP(proveedorId?: number) {
    const where: any = { estado: { in: ["pendiente", "parcial", "vencida"] } }
    if (proveedorId) where.proveedorId = proveedorId

    const cuentas = await prisma.cuentaPagar.findMany({
      where,
      include: { proveedor: { select: { id: true, nombre: true, cuit: true } } },
      orderBy: { fechaVencimiento: "asc" },
    })

    const hoy = new Date()
    const buckets = { corriente: 0, d30: 0, d60: 0, d90: 0, mas90: 0 }
    const detalle: any[] = []

    for (const cp of cuentas) {
      const saldo = Number(cp.saldo)
      const diasVencido = Math.floor((hoy.getTime() - new Date(cp.fechaVencimiento).getTime()) / 86400000)

      if (diasVencido <= 0) buckets.corriente += saldo
      else if (diasVencido <= 30) buckets.d30 += saldo
      else if (diasVencido <= 60) buckets.d60 += saldo
      else if (diasVencido <= 90) buckets.d90 += saldo
      else buckets.mas90 += saldo

      if (diasVencido > 0 && cp.estado === "pendiente") {
        await prisma.cuentaPagar.update({ where: { id: cp.id }, data: { estado: "vencida" } })
      }

      detalle.push({
        id: cp.id,
        proveedor: cp.proveedor,
        compraId: cp.compraId,
        cuota: cp.numeroCuota,
        montoOriginal: Number(cp.montoOriginal),
        saldo,
        fechaVencimiento: cp.fechaVencimiento,
        diasVencido: Math.max(0, diasVencido),
      })
    }

    return { buckets, total: Object.values(buckets).reduce((a, b) => a + b, 0), detalle }
  }

  // ─── NC REVERSAL ──────────────────────────────────────────────────────────

  /**
   * Reverses CC records when a Nota de Crédito is emitted.
   * Finds the CC records linked to the original factura and reduces their saldo.
   * If the NC total exceeds a single CC saldo, the excess is applied to subsequent cuotas.
   */
  async reversarCCPorNC(notaCreditoId: number, facturaId: number, total: number): Promise<void> {
    // Get outstanding CC records for the original factura, ordered by cuota (latest first)
    const cuentas = await prisma.cuentaCobrar.findMany({
      where: {
        facturaId,
        estado: { in: ["pendiente", "parcial", "vencida"] },
      },
      orderBy: { numeroCuota: "desc" },
    })

    let restante = total
    for (const cc of cuentas) {
      if (restante <= 0) break

      const saldoActual = Number(cc.saldo)
      const aDescontar = Math.min(restante, saldoActual)
      const nuevoSaldo = Math.max(0, saldoActual - aDescontar)

      await prisma.cuentaCobrar.update({
        where: { id: cc.id },
        data: {
          saldo: nuevoSaldo,
          estado: nuevoSaldo <= 0 ? "pagada" : "parcial",
          observaciones: `Reducido por NC #${notaCreditoId} — $${aDescontar.toFixed(2)}`,
        },
      })

      restante -= aDescontar
    }

    // If NC exceeds all outstanding CC, create a credit balance (saldo a favor)
    if (restante > 0) {
      await prisma.cuentaCobrar.create({
        data: {
          facturaId,
          clienteId: cuentas[0]?.clienteId ?? 0,
          numeroCuota: 0,
          montoOriginal: -restante,
          saldo: -restante,
          fechaEmision: new Date(),
          fechaVencimiento: new Date(),
          estado: "saldo_favor",
          observaciones: `Saldo a favor por NC #${notaCreditoId}`,
        },
      })
    }
  }
}

// ─── EVENT BUS HANDLER REGISTRATION ─────────────────────────────────────────────

const cuentasService = new CuentasService()

eventBus.on<FacturaEmitidaPayload>("FACTURA_EMITIDA", "cc_por_venta", async (event) => {
  await cuentasService.generarCCPorFactura(event.payload.facturaId)
})

eventBus.on<CompraRegistradaPayload>("COMPRA_REGISTRADA", "cp_por_compra", async (event) => {
  await cuentasService.generarCPPorCompra(event.payload.compraId)
})

eventBus.on<NCEmitidaPayload>("NC_EMITIDA", "cc_reversal_por_nc", async (event) => {
  await cuentasService.reversarCCPorNC(
    event.payload.notaCreditoId,
    event.payload.facturaId,
    event.payload.total,
  )
})

export { cuentasService }
