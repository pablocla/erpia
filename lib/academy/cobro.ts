import { isStripeConfigured } from "@/lib/config/env"
import { crearPreferenciaPago } from "@/lib/mercadopago/mercadopago-service"
import { createStripeCheckoutSession } from "@/lib/stripe/stripe-service"

export type CobroOk = { ok: true; url: string; paymentId: string }
export type CobroError = { ok: false; status: 503; error: string }

/**
 * Checkout real. Sin claves → 503. No devuelve una URL de mentira.
 */
export async function iniciarCobroAcademy(input: {
  empresaId: number
  moneda: "ARS" | "USD"
  monto: number
  titulo: string
  externalReference: string
  email: string
  successUrl: string
  cancelUrl: string
}): Promise<CobroOk | CobroError> {
  if (input.moneda === "USD") {
    if (!isStripeConfigured()) {
      return { ok: false, status: 503, error: "Stripe no configurado" }
    }
    const session = await createStripeCheckoutSession({
      empresaId: input.empresaId,
      amount: input.monto,
      currency: "usd",
      title: input.titulo,
      externalReference: input.externalReference,
      customerEmail: input.email,
      successUrl: input.successUrl,
      cancelUrl: input.cancelUrl,
      metadata: { external_reference: input.externalReference },
    })
    if (!session.url || session.mock) {
      return { ok: false, status: 503, error: "Stripe no configurado" }
    }
    return { ok: true, url: session.url, paymentId: session.id }
  }

  try {
    const pref = await crearPreferenciaPago({
      empresaId: input.empresaId,
      titulo: input.titulo,
      monto: input.monto,
      emailPagador: input.email,
      externalReference: input.externalReference,
      backUrls: {
        success: input.successUrl,
        failure: input.cancelUrl,
        pending: input.successUrl,
      },
      marketplaceFee: 0,
    })
    const url = pref.initPoint || pref.init_point || pref.sandbox_init_point
    const paymentId = String(pref.id ?? "")
    if (!url || !paymentId) {
      return { ok: false, status: 503, error: "Mercado Pago no devolvió el checkout" }
    }
    return { ok: true, url, paymentId }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mercado Pago no configurado"
    return { ok: false, status: 503, error: message }
  }
}
