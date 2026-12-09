/**
 * P0 — /api/impresion/pdf: verifica que el comprobante a imprimir sea de la empresa
 * de la sesión ANTES de generar el HTML. Los generadores de lib/printer/pdf-service.ts
 * buscan por id (findUnique) sin filtrar empresa; esta guarda corta la fuga.
 *
 * Modelos sin empresaId propio se scopean por relación:
 *   recepcionCompra → ordenCompra.empresaId
 *   recibo          → cliente.empresaId
 *   ordenPago       → proveedor.empresaId
 */

import { prisma } from "@/lib/prisma"
import { whereEmpresa } from "@/lib/auth/empresa-guard"

export const TIPOS_IMPRESION_CON_COMPROBANTE = [
  "factura",
  "nc",
  "nd",
  "remito",
  "presupuesto",
  "oc",
  "remito-transferencia",
  "remito-entrada",
  "pedido",
  "recibo",
  "orden-pago",
  "certificado-retencion-recibo",
  "certificado-retencion-op",
] as const

export type TipoImpresionComprobante = (typeof TIPOS_IMPRESION_CON_COMPROBANTE)[number]

type Finder = (where: Record<string, unknown>) => Promise<{ id: number } | null>

const FINDERS: Record<TipoImpresionComprobante, Finder> = {
  factura: (where) => prisma.factura.findFirst({ where, select: { id: true } }),
  nc: (where) => prisma.notaCredito.findFirst({ where, select: { id: true } }),
  nd: (where) => prisma.notaDebito.findFirst({ where, select: { id: true } }),
  remito: (where) => prisma.remito.findFirst({ where, select: { id: true } }),
  presupuesto: (where) => prisma.presupuesto.findFirst({ where, select: { id: true } }),
  oc: (where) => prisma.ordenCompra.findFirst({ where, select: { id: true } }),
  "remito-transferencia": (where) =>
    prisma.transferenciaDeposito.findFirst({ where, select: { id: true } }),
  "remito-entrada": (where) => prisma.recepcionCompra.findFirst({ where, select: { id: true } }),
  pedido: (where) => prisma.pedidoVenta.findFirst({ where, select: { id: true } }),
  recibo: (where) => prisma.recibo.findFirst({ where, select: { id: true } }),
  "orden-pago": (where) => prisma.ordenPago.findFirst({ where, select: { id: true } }),
  "certificado-retencion-recibo": (where) => prisma.recibo.findFirst({ where, select: { id: true } }),
  "certificado-retencion-op": (where) => prisma.ordenPago.findFirst({ where, select: { id: true } }),
}

function scopePorTipo(tipo: TipoImpresionComprobante, empresaId: number, id: number) {
  switch (tipo) {
    case "remito-entrada":
      return { id, ordenCompra: whereEmpresa(empresaId) }
    case "recibo":
    case "certificado-retencion-recibo":
      return { id, cliente: whereEmpresa(empresaId) }
    case "orden-pago":
    case "certificado-retencion-op":
      return { id, proveedor: whereEmpresa(empresaId) }
    default:
      return whereEmpresa(empresaId, { id })
  }
}

export function esTipoImpresionConComprobante(tipo: string): tipo is TipoImpresionComprobante {
  return (TIPOS_IMPRESION_CON_COMPROBANTE as readonly string[]).includes(tipo)
}

/** true si el comprobante existe y pertenece a la empresa; false si no existe o es de otra. */
export async function comprobanteImpresionEsDeEmpresa(
  tipo: TipoImpresionComprobante,
  id: number,
  empresaId: number,
): Promise<boolean> {
  const row = await FINDERS[tipo](scopePorTipo(tipo, empresaId, id))
  return row !== null
}
