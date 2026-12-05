/**
 * Liquidez Service — Reportes Gerenciales P0 y Estado de Flujo de Efectivo (EFE)
 *
 * 100% multi-tenant (scoped por empresaId desde JWT):
 * 1. Aging de Cuentas por Cobrar (CxC) y Cuentas por Pagar (CxP): al día, 1-30, 31-60, 61-90, +90 días
 * 2. Cash Flow Proyectado a 30 / 60 / 90 días (Cajas + CxC + CxP + Cheques pendientes)
 * 3. Estado de Flujo de Efectivo (EFE método directo: Operativas, Inversión, Financiación)
 */

import { prisma } from "@/lib/prisma"
import { buildWaMeUrl, messageCobroCliente } from "@/lib/comercial/whatsapp-copy"

export type AgingBucketKey = "al_dia" | "d1_30" | "d31_60" | "d61_90" | "d90_mas"

export interface AgingBucket {
  key: AgingBucketKey
  label: string
  monto: number
  cantidad: number
  porcentaje: number
}

export interface AgingDetalleItem {
  id: number
  contraparteId: number
  contraparteNombre: string
  telefono: string | null
  saldo: number
  fechaVencimiento: string
  diasAtraso: number
  bucket: AgingBucketKey
  referencia: string
  whatsappUrl: string | null
}

export interface AgingBloque {
  total: number
  totalVencido: number
  cantidadPendiente: number
  buckets: AgingBucket[]
  detalle: AgingDetalleItem[]
}

export interface CashFlowHorizonte {
  dias: 30 | 60 | 90
  label: string
  ingresosEsperados: number
  egresosEsperados: number
  flujoNeto: number
  saldoProyectado: number
  alertaDeficit: boolean
}

export interface EstadoFlujoEfectivo {
  desde: string
  hasta: string
  saldoInicial: number
  operativas: {
    cobrosClientes: number
    pagosProveedores: number
    otrosIngresosOperativos: number
    otrosEgresosOperativos: number
    neto: number
  }
  inversion: {
    ingresos: number
    egresos: number
    neto: number
  }
  financiacion: {
    ingresos: number
    egresos: number
    neto: number
  }
  variacionNeta: number
  saldoFinal: number
  cantidadMovimientos: number
}

const BUCKET_LABELS: Record<AgingBucketKey, string> = {
  al_dia: "Al día / por vencer",
  d1_30: "Vencido 1–30 días",
  d31_60: "Vencido 31–60 días",
  d61_90: "Vencido 61–90 días",
  d90_mas: "Vencido +90 días",
}

const BUCKET_ORDER: AgingBucketKey[] = ["al_dia", "d1_30", "d31_60", "d61_90", "d90_mas"]

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function clasificarAgingBucket(fechaVencimiento: Date, fechaCorte: Date): {
  diasAtraso: number
  bucket: AgingBucketKey
} {
  const diffMs = fechaCorte.getTime() - fechaVencimiento.getTime()
  const dias = Math.floor(diffMs / 86_400_000)
  if (dias <= 0) return { diasAtraso: 0, bucket: "al_dia" }
  if (dias <= 30) return { diasAtraso: dias, bucket: "d1_30" }
  if (dias <= 60) return { diasAtraso: dias, bucket: "d31_60" }
  if (dias <= 90) return { diasAtraso: dias, bucket: "d61_90" }
  return { diasAtraso: dias, bucket: "d90_mas" }
}

function armarBloqueAging(items: AgingDetalleItem[]): AgingBloque {
  const map = new Map<AgingBucketKey, { monto: number; cantidad: number }>()
  for (const key of BUCKET_ORDER) map.set(key, { monto: 0, cantidad: 0 })

  let total = 0
  let totalVencido = 0

  for (const item of items) {
    const acc = map.get(item.bucket)!
    acc.monto = round2(acc.monto + item.saldo)
    acc.cantidad += 1
    total = round2(total + item.saldo)
    if (item.diasAtraso > 0) totalVencido = round2(totalVencido + item.saldo)
  }

  const buckets: AgingBucket[] = BUCKET_ORDER.map((key) => {
    const acc = map.get(key)!
    return {
      key,
      label: BUCKET_LABELS[key],
      monto: acc.monto,
      cantidad: acc.cantidad,
      porcentaje: total > 0 ? round2((acc.monto / total) * 100) : 0,
    }
  })

  const detalleOrdenado = [...items].sort(
    (a, b) => b.diasAtraso - a.diasAtraso || b.saldo - a.saldo,
  )

  return {
    total,
    totalVencido,
    cantidadPendiente: items.length,
    buckets,
    detalle: detalleOrdenado.slice(0, 100),
  }
}

export function clasificarCategoriaEFE(concepto: string): "operativas" | "inversion" | "financiacion" {
  const c = concepto.toLowerCase()
  if (/activo fijo|maquinaria|equipamiento|rodado|inmueble|inversi[oó]n|plazo fijo|fci|cedear|bono/.test(c)) {
    return "inversion"
  }
  if (/pr[eé]stamo|cr[eé]dito bancario|aporte socio|retiro socio|dividendo|capital|cuota pr[eé]stamo/.test(c)) {
    return "financiacion"
  }
  return "operativas"
}

export class LiquidezService {
  async getAgingCuentas(empresaId: number, fechaCorte: Date = new Date()) {
    const [cxcRaw, cxpRaw] = await Promise.all([
      prisma.cuentaCobrar.findMany({
        where: {
          cliente: { empresaId },
          estado: { in: ["pendiente", "parcial", "vencida"] },
          saldo: { gt: 0 },
        },
        include: {
          cliente: { select: { id: true, nombre: true, telefono: true } },
          factura: { select: { tipo: true, numero: true } },
        },
      }),
      prisma.cuentaPagar.findMany({
        where: {
          proveedor: { empresaId },
          estado: { in: ["pendiente", "parcial", "vencida"] },
          saldo: { gt: 0 },
        },
        include: {
          proveedor: { select: { id: true, nombre: true, telefono: true } },
          compra: { select: { tipo: true, numero: true } },
        },
      }),
    ])

    const cxcItems: AgingDetalleItem[] = cxcRaw.map((c) => {
      const saldo = round2(Number(c.saldo))
      const { diasAtraso, bucket } = clasificarAgingBucket(c.fechaVencimiento, fechaCorte)
      const ref = c.factura
        ? `Comp. ${c.factura.tipo}-${c.factura.numero}`
        : c.observaciones?.trim() || `Cuota #${c.numeroCuota}`
      const msg = messageCobroCliente({
        nombre: c.cliente.nombre,
        saldo,
        referencia: ref,
      })
      return {
        id: c.id,
        contraparteId: c.cliente.id,
        contraparteNombre: c.cliente.nombre,
        telefono: c.cliente.telefono,
        saldo,
        fechaVencimiento: c.fechaVencimiento.toISOString().slice(0, 10),
        diasAtraso,
        bucket,
        referencia: ref,
        whatsappUrl: buildWaMeUrl(c.cliente.telefono, msg),
      }
    })

    const cxpItems: AgingDetalleItem[] = cxpRaw.map((p) => {
      const saldo = round2(Number(p.saldo))
      const { diasAtraso, bucket } = clasificarAgingBucket(p.fechaVencimiento, fechaCorte)
      const ref = p.compra
        ? `Compra ${p.compra.tipo}-${p.compra.numero}`
        : p.observaciones?.trim() || `Cuota #${p.numeroCuota}`
      return {
        id: p.id,
        contraparteId: p.proveedor.id,
        contraparteNombre: p.proveedor.nombre,
        telefono: p.proveedor.telefono,
        saldo,
        fechaVencimiento: p.fechaVencimiento.toISOString().slice(0, 10),
        diasAtraso,
        bucket,
        referencia: ref,
        whatsappUrl: null,
      }
    })

    const cobrar = armarBloqueAging(cxcItems)
    const pagar = armarBloqueAging(cxpItems)

    return {
      fechaCorte: fechaCorte.toISOString().slice(0, 10),
      posicionNeta: round2(cobrar.total - pagar.total),
      cobrar,
      pagar,
    }
  }

  async getCashFlowProyectado(empresaId: number, fechaBase: Date = new Date()) {
    const limite90 = new Date(fechaBase.getTime() + 90 * 86_400_000)

    const [cajasAbiertas, cxc, cxp, cheques] = await Promise.all([
      prisma.caja.findMany({
        where: { empresaId, estado: "abierta" },
        include: {
          movimientos: { select: { tipo: true, monto: true } },
        },
      }),
      prisma.cuentaCobrar.findMany({
        where: {
          cliente: { empresaId },
          estado: { in: ["pendiente", "parcial", "vencida"] },
          saldo: { gt: 0 },
          fechaVencimiento: { lte: limite90 },
        },
        select: { saldo: true, fechaVencimiento: true },
      }),
      prisma.cuentaPagar.findMany({
        where: {
          proveedor: { empresaId },
          estado: { in: ["pendiente", "parcial", "vencida"] },
          saldo: { gt: 0 },
          fechaVencimiento: { lte: limite90 },
        },
        select: { saldo: true, fechaVencimiento: true },
      }),
      prisma.cheque.findMany({
        where: {
          estado: { in: ["cartera", "depositado"] },
          fechaVencimiento: { lte: limite90 },
          OR: [
            { cliente: { empresaId } },
            { proveedor: { empresaId } },
            { cuentaDeposito: { empresaId } },
            { cuentaEmisor: { empresaId } },
          ],
        },
        select: { tipoCheque: true, monto: true, fechaVencimiento: true },
      }),
    ])

    let saldoActualCaja = 0
    for (const caja of cajasAbiertas) {
      saldoActualCaja += Number(caja.saldoInicial)
      for (const m of caja.movimientos) {
        saldoActualCaja += m.tipo === "ingreso" ? Number(m.monto) : -Number(m.monto)
      }
    }
    saldoActualCaja = round2(saldoActualCaja)

    const horizontes: CashFlowHorizonte[] = ([30, 60, 90] as const).map((dias) => {
      const tope = new Date(fechaBase.getTime() + dias * 86_400_000)
      let ingresos = 0
      let egresos = 0

      for (const c of cxc) {
        if (c.fechaVencimiento <= tope) ingresos += Number(c.saldo)
      }
      for (const p of cxp) {
        if (p.fechaVencimiento <= tope) egresos += Number(p.saldo)
      }
      for (const ch of cheques) {
        if (ch.fechaVencimiento <= tope) {
          if (ch.tipoCheque === "tercero") ingresos += Number(ch.monto)
          else egresos += Number(ch.monto)
        }
      }

      ingresos = round2(ingresos)
      egresos = round2(egresos)
      const flujoNeto = round2(ingresos - egresos)
      const saldoProyectado = round2(saldoActualCaja + flujoNeto)

      return {
        dias,
        label: `Próximos ${dias} días`,
        ingresosEsperados: ingresos,
        egresosEsperados: egresos,
        flujoNeto,
        saldoProyectado,
        alertaDeficit: saldoProyectado < 0,
      }
    })

    return {
      fechaBase: fechaBase.toISOString().slice(0, 10),
      saldoActualCaja,
      cajasAbiertas: cajasAbiertas.length,
      horizontes,
      tieneAlertaDeficit: horizontes.some((h) => h.alertaDeficit),
    }
  }

  async getEstadoFlujoEfectivo(
    empresaId: number,
    desde: Date,
    hasta: Date,
  ): Promise<EstadoFlujoEfectivo> {
    const [previos, periodo] = await Promise.all([
      prisma.movimientoCaja.findMany({
        where: {
          caja: { empresaId },
          createdAt: { lt: desde },
        },
        select: { tipo: true, monto: true },
      }),
      prisma.movimientoCaja.findMany({
        where: {
          caja: { empresaId },
          createdAt: { gte: desde, lte: hasta },
        },
        select: { tipo: true, monto: true, concepto: true },
      }),
    ])

    let saldoInicial = 0
    for (const m of previos) {
      saldoInicial += m.tipo === "ingreso" ? Number(m.monto) : -Number(m.monto)
    }
    saldoInicial = round2(saldoInicial)

    const op = {
      cobrosClientes: 0,
      pagosProveedores: 0,
      otrosIngresosOperativos: 0,
      otrosEgresosOperativos: 0,
      neto: 0,
    }
    const inv = { ingresos: 0, egresos: 0, neto: 0 }
    const fin = { ingresos: 0, egresos: 0, neto: 0 }

    for (const m of periodo) {
      const monto = Number(m.monto)
      const cat = clasificarCategoriaEFE(m.concepto)
      const esIngreso = m.tipo === "ingreso"

      if (cat === "inversion") {
        if (esIngreso) inv.ingresos += monto
        else inv.egresos += monto
      } else if (cat === "financiacion") {
        if (esIngreso) fin.ingresos += monto
        else fin.egresos += monto
      } else {
        const c = m.concepto.toLowerCase()
        if (esIngreso) {
          if (/venta|factura|cobro|cuota|se[ñn]a|recibo|pos|fiado/.test(c)) {
            op.cobrosClientes += monto
          } else {
            op.otrosIngresosOperativos += monto
          }
        } else {
          if (/compra|proveedor|orden de pago|mercader[ií]a|insumo/.test(c)) {
            op.pagosProveedores += monto
          } else {
            op.otrosEgresosOperativos += monto
          }
        }
      }
    }

    op.cobrosClientes = round2(op.cobrosClientes)
    op.pagosProveedores = round2(op.pagosProveedores)
    op.otrosIngresosOperativos = round2(op.otrosIngresosOperativos)
    op.otrosEgresosOperativos = round2(op.otrosEgresosOperativos)
    op.neto = round2(
      op.cobrosClientes + op.otrosIngresosOperativos - op.pagosProveedores - op.otrosEgresosOperativos,
    )

    inv.ingresos = round2(inv.ingresos)
    inv.egresos = round2(inv.egresos)
    inv.neto = round2(inv.ingresos - inv.egresos)

    fin.ingresos = round2(fin.ingresos)
    fin.egresos = round2(fin.egresos)
    fin.neto = round2(fin.ingresos - fin.egresos)

    const variacionNeta = round2(op.neto + inv.neto + fin.neto)
    const saldoFinal = round2(saldoInicial + variacionNeta)

    return {
      desde: desde.toISOString().slice(0, 10),
      hasta: hasta.toISOString().slice(0, 10),
      saldoInicial,
      operativas: op,
      inversion: inv,
      financiacion: fin,
      variacionNeta,
      saldoFinal,
      cantidadMovimientos: periodo.length,
    }
  }
}

export const liquidezService = new LiquidezService()
