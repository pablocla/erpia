export interface CalculadoraPrecioInput {
  montoObjetivo: number
  modo: "desde_neto" | "desde_precio_final"
  alicuotaIvaPct: number
  comisionMpPct: number
  alicuotaIibbPct: number
}

export interface CalculadoraPrecioResultado {
  precioFinalCliente: number
  netoSinIva: number
  montoIva: number
  comisionMp: number
  ivaComisionMp: number
  retencionIibb: number
  netoEnBolsillo: number
  costoTotalPct: number
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Calculadora comercial Argentina:
 * - Modo `desde_neto`: calcula cuánto cobrar al cliente final (`precioFinalCliente`) para que tras
 *   descontar IVA débito, comisión MP (+ 21% IVA sobre comisión) e IIBB te quede `montoObjetivo`.
 * - Modo `desde_precio_final`: desglosa cuánto queda limpio en mano a partir del precio al público.
 */
export function calcularPrecioVentaAr(input: CalculadoraPrecioInput): CalculadoraPrecioResultado {
  const objetivo = Math.max(0, Number(input.montoObjetivo) || 0)
  const ivaRate = Math.max(0, Math.min(27, Number(input.alicuotaIvaPct) || 0)) / 100
  const mpBaseRate = Math.max(0, Math.min(25, Number(input.comisionMpPct) || 0)) / 100
  const mpConIvaRate = mpBaseRate * 1.21
  const iibbRate = Math.max(0, Math.min(10, Number(input.alicuotaIibbPct) || 0)) / 100

  // Proporción de débito fiscal respecto del precio final P: P * (ivaRate / (1 + ivaRate))
  const factorIvaSobrePrecio = ivaRate > 0 ? ivaRate / (1 + ivaRate) : 0
  // Retención IIBB estimada sobre base imponible neta: (P / (1 + ivaRate)) * iibbRate
  const factorIibbSobrePrecio = iibbRate / (1 + ivaRate)

  const tasaRetencionTotalSobrePrecio = factorIvaSobrePrecio + mpConIvaRate + factorIibbSobrePrecio
  const factorBolsillo = Math.max(0.05, 1 - tasaRetencionTotalSobrePrecio)

  const precioFinalCliente =
    input.modo === "desde_neto" ? round2(objetivo / factorBolsillo) : round2(objetivo)

  const netoSinIva = round2(precioFinalCliente / (1 + ivaRate))
  const montoIva = round2(precioFinalCliente - netoSinIva)
  const comisionMp = round2(precioFinalCliente * mpBaseRate)
  const ivaComisionMp = round2(comisionMp * 0.21)
  const retencionIibb = round2(netoSinIva * iibbRate)
  const netoEnBolsillo = round2(
    precioFinalCliente - montoIva - comisionMp - ivaComisionMp - retencionIibb,
  )
  const costoTotalPct =
    precioFinalCliente > 0
      ? round2(((precioFinalCliente - netoEnBolsillo) / precioFinalCliente) * 100)
      : 0

  return {
    precioFinalCliente,
    netoSinIva,
    montoIva,
    comisionMp,
    ivaComisionMp,
    retencionIibb,
    netoEnBolsillo,
    costoTotalPct,
  }
}
