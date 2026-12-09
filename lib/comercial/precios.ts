/**
 * Fuente única de verdad (SSOT) para precios comerciales en ARS + IVA (tabla Dec 3).
 * Todos los catálogos, checkout, Mercado Pago, landing y bot consumen estas constantes.
 */

export const IVA_ALICUOTA_AR = 0.21

/** Piso mínimo mensual neto (+ IVA) para cualquier suscripción de pago */
export const PRECIO_MINIMO_SUSCRIPCION_ARS = 20_000

/** Precios netos mensuales en ARS (+ IVA) */
export const CLAVER_PRECIOS_MENSUAL_ARS = {
  piso: PRECIO_MINIMO_SUSCRIPCION_ARS, // $20.000
  starter: 29_900, // $29.900 — Mostrador / POS / Oficios
  packBar: 34_900, // $34.900 — Pack Bar
  pro: 49_900, // $49.900 — Pro / Core + Tu Rubro
  omnicanalAddon: 34_900, // Add-on omnicanal sobre Core → total $84.800
  omnicanalTotal: 84_800, // $84.800 — Omnicanal Argentina
  setup: 50_000, // $50.000 pago único puesta en marcha asistida
} as const

/** Precios netos anuales (10 cuotas = 2 meses gratis) */
export const CLAVER_PRECIOS_ANUAL_ARS = {
  starter: CLAVER_PRECIOS_MENSUAL_ARS.starter * 10, // $299.000
  packBar: CLAVER_PRECIOS_MENSUAL_ARS.packBar * 10, // $349.000
  pro: CLAVER_PRECIOS_MENSUAL_ARS.pro * 10, // $499.000
  omnicanalAddon: CLAVER_PRECIOS_MENSUAL_ARS.omnicanalAddon * 10, // $349.000
  omnicanalTotal: CLAVER_PRECIOS_MENSUAL_ARS.omnicanalTotal * 10, // $848.000
} as const

export const CLAVER_PRICING_TABLE = {
  pisoMinimoMensualNeto: PRECIO_MINIMO_SUSCRIPCION_ARS,
  starterMensualNeto: CLAVER_PRECIOS_MENSUAL_ARS.starter,
  packBarMensualNeto: CLAVER_PRECIOS_MENSUAL_ARS.packBar,
  proMensualNeto: CLAVER_PRECIOS_MENSUAL_ARS.pro,
  omnicanalAddonMensualNeto: CLAVER_PRECIOS_MENSUAL_ARS.omnicanalAddon,
  omnicanalTotalMensualNeto: CLAVER_PRECIOS_MENSUAL_ARS.omnicanalTotal,
  setupUnicoNeto: CLAVER_PRECIOS_MENSUAL_ARS.setup,
  ivaAlicuota: IVA_ALICUOTA_AR,
} as const

export function calcularAnualNeto(mensualNeto: number): number {
  return Math.round(Number(mensualNeto) || 0) * 10
}

/** Calcula el monto final con IVA incluido (para cobro efectivo en pasarela). */
export function calcularMontoConIva(netoArs: number, alicuota = IVA_ALICUOTA_AR): number {
  const n = Math.round(Number(netoArs) || 0)
  if (n <= 0) return 0
  return Math.round(n * (1 + alicuota) * 100) / 100
}
