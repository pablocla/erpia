import { NextRequest, NextResponse } from "next/server"
import { confirmarSaldoOficioPorPaymentId } from "@/lib/oficios/aplicar-sena-mp"

/**
 * Callback público post-checkout MP para saldo de Oficio.
 * Requiere payment_id real; fail-closed si no está aprobado.
 */
export async function POST(
  request: NextRequest,
  props: { params: Promise<{ token: string }> },
) {
  const params = await props.params
  try {
    const body = await request.json().catch(() => ({}))
    const mpPaymentId = String(
      body.paymentId ?? body.payment_id ?? body.collection_id ?? "",
    ).trim()

    if (!mpPaymentId || mpPaymentId === "null" || mpPaymentId === "undefined") {
      return NextResponse.json(
        {
          ok: false,
          error: "Falta payment_id de Mercado Pago. No se marca saldo sin cobro verificado.",
        },
        { status: 400 },
      )
    }

    const result = await confirmarSaldoOficioPorPaymentId({
      tokenPublico: params.token,
      mpPaymentId,
    })

    if (!result.ok) {
      const status = result.error.includes("no está configurado")
        ? 503
        : result.error === "Trabajo no encontrado"
          ? 404
          : 400
      return NextResponse.json({ ok: false, error: result.error }, { status })
    }

    return NextResponse.json({ ok: true, data: result })
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
}
