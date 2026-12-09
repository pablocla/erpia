import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { subscribeSkuCheckout } from "@/lib/billing/billing-checkout-service"
import { DatosFiscalesError } from "@/lib/billing/datos-fiscales-suscriptor"

/**
 * POST /api/billing/subscribe
 * Body: { sku, preferCredit? }
 */
export async function POST(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const body = await request.json().catch(() => ({}))
    const sku = typeof body.sku === "string" ? body.sku : typeof body.slug === "string" ? body.slug : ""
    if (!sku) {
      return NextResponse.json({ error: "sku requerido" }, { status: 400 })
    }

    const result = await subscribeSkuCheckout({
      empresaId: ctx.auth.empresaId,
      userId: ctx.auth.userId,
      email: ctx.auth.email,
      sku,
      preferCredit: body.preferCredit !== false,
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
    console.error("[billing/subscribe]", e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Error al suscribir" },
      { status: 500 },
    )
  }
}
