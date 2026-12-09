import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { createPlanSubscriptionCheckout } from "@/lib/billing/billing-checkout-service"
import { DatosFiscalesError } from "@/lib/billing/datos-fiscales-suscriptor"

/**
 * POST /api/billing/create-subscription
 * 1) Intenta pagar con crédito de comisiones partner
 * 2) Si no alcanza → preapproval Mercado Pago (o mock)
 */
export async function POST(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const body = await request.json().catch(() => ({}))
    const preferCredit = body.preferCredit !== false
    const billingCycle: "monthly" | "annual" = body.billingCycle === "annual" ? "annual" : "monthly"

    const result = await createPlanSubscriptionCheckout({
      empresaId: ctx.auth.empresaId,
      userId: ctx.auth.userId,
      email: ctx.auth.email,
      preferCredit,
      billingCycle,
      datosFiscales: body.datosFiscales,
    })

    return NextResponse.json(result)
  } catch (e) {
    if (e instanceof DatosFiscalesError) {
      return NextResponse.json(
        { error: e.message, code: e.code, campos: e.campos },
        { status: 400 },
      )
    }
    console.error("[billing/create-subscription]", e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Error al crear suscripción" },
      { status: 500 },
    )
  }
}
