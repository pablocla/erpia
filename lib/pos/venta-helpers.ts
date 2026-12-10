/**
 * Neto / IVA / total de una línea POS y código AFIP del comprobante.
 * Fuera de la route: el App Router solo puede exportar handlers HTTP.
 */

const TIPO_CBTE_AFIP: Record<string, number> = { A: 1, B: 6, C: 11, ticket: 6 }

export function calcularLinea(
  precioUnitario: number,
  cantidad: number,
  porcentajeIva: number,
  descuento: number,
): { neto: number; iva: number; total: number } {
  const baseConDescuento = precioUnitario * cantidad * (1 - descuento / 100)
  const neto = parseFloat((baseConDescuento / (1 + porcentajeIva / 100)).toFixed(2))
  const iva = parseFloat((baseConDescuento - neto).toFixed(2))
  const total = parseFloat(baseConDescuento.toFixed(2))
  return { neto, iva, total }
}

export function tipoCbteDesde(tipo: string): number {
  return TIPO_CBTE_AFIP[tipo] ?? 6
}
