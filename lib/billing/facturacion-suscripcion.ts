/**
 * Facturación de suscripción → growth loop de afiliados.
 * Enganche desde activarSuscripcionPagada / webhooks MP.
 */

import { prisma } from "@/lib/prisma"
import { getOfertaEmpresa } from "@/lib/comercial/ofertas-comerciales"
import { aplicarPisoPrecioSuscripcion } from "@/lib/comercial/precio-minimo"
import { CLAVER_PRECIOS_MENSUAL_ARS } from "@/lib/comercial/precios"
import { registrarComisionesPorPago } from "@/lib/partners/affiliate-service"
import {
  registrarComprobanteSuscripcion,
  type RegistrarComprobanteResult,
} from "@/lib/billing/comprobantes-suscripcion"

/**
 * Resuelve monto ARS del periodo a comisionar (mejor esfuerzo).
 * Usa precio de ProductoComercial del primer SKU monetizado o piso comercial.
 */
export async function resolverMontoSuscripcionPagada(
  empresaId: number,
  skus: string[],
): Promise<number> {
  for (const sku of skus) {
    const prod = await prisma.productoComercial.findUnique({
      where: { sku },
      select: { precioArs: true },
    })
    if (prod && Number(prod.precioArs) > 0) {
      return aplicarPisoPrecioSuscripcion(Number(prod.precioArs))
    }
  }

  try {
    const oferta = await getOfertaEmpresa(empresaId)
    // Algunas ofertas exponen precio en metadata — fallback fijo de pack base
    if (oferta.monetizar.includes("core.claver")) {
      return aplicarPisoPrecioSuscripcion(CLAVER_PRECIOS_MENSUAL_ARS.pro)
    }
  } catch {
    /* ignore */
  }

  return aplicarPisoPrecioSuscripcion(CLAVER_PRECIOS_MENSUAL_ARS.pro)
}

/**
 * Llamar cuando se confirma pago de suscripción (MP authorized / mock).
 */
export async function onSuscripcionPagada(params: {
  empresaId: number
  skus: string[]
  montoOverride?: number
  /** G-02: neto efectivamente cobrado por MP (transaction_amount / 1.21), si se conoce */
  montoFacturaNeto?: number
}): Promise<{ comisionesCreadas: number; comprobante?: RegistrarComprobanteResult | null }> {
  const monto =
    params.montoOverride != null && params.montoOverride > 0
      ? params.montoOverride
      : await resolverMontoSuscripcionPagada(params.empresaId, params.skus)

  // G-02 (CLV-11): Factura A/B al suscriptor. Idempotente por período; nunca rompe el cobro.
  let comprobante: RegistrarComprobanteResult | null = null
  try {
    comprobante = await registrarComprobanteSuscripcion({
      empresaId: params.empresaId,
      skus: params.skus,
      montoNeto:
        params.montoFacturaNeto != null && params.montoFacturaNeto > 0
          ? params.montoFacturaNeto
          : monto,
    })
  } catch (err) {
    console.warn("[billing] comprobante de suscripción no registrado:", err)
  }

  const sku = params.skus[0] ?? "core.claver"
  const result = await registrarComisionesPorPago({
    empresaId: params.empresaId,
    montoPagado: monto,
    sku,
  })

  return { comisionesCreadas: result.creadas, comprobante }
}
