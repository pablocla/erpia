import { NextResponse } from "next/server"

/**
 * Deprecado: el self-order anterior respondía "Comanda enviada a cocina" SIN persistir.
 * El pedido real desde el QR de la mesa es POST /api/public/menu/{empresaId}/pedido
 * (crea Comanda + LineaComanda en enviada_cocina).
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error: "Endpoint reemplazado. Usá POST /api/public/menu/{empresaId}/pedido.",
    },
    { status: 410 },
  )
}
