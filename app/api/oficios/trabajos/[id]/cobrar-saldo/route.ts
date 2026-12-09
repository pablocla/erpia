import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { registrarCobroSaldoTrabajo } from "@/lib/oficios/oficios-service"

const cobroSaldoSchema = z.object({
  medioPagoFinal: z
    .enum(["efectivo", "transferencia", "mercadopago", "tarjeta", "otro"])
    .default("transferencia"),
  mpPaymentIdSaldo: z.string().max(100).optional(),
})

/**
 * POST /api/oficios/trabajos/[id]/cobrar-saldo
 * Marca el saldo final como cobrado y finaliza el trabajo si seguía abierto.
 */
export async function POST(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  const params = await props.params
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json().catch(() => ({}))
    const parsed = cobroSaldoSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Datos inválidos", detalles: parsed.error.flatten() },
        { status: 400 },
      )
    }

    const updated = await registrarCobroSaldoTrabajo(
      auth.auth.empresaId,
      params.id,
      parsed.data,
    )
    if (!updated) {
      return NextResponse.json({ ok: false, error: "Trabajo no encontrado" }, { status: 404 })
    }

    return NextResponse.json({ ok: true, data: updated })
  } catch (error) {
    console.error("[POST /api/oficios/trabajos/[id]/cobrar-saldo]", error)
    return NextResponse.json(
      { ok: false, error: "No se pudo registrar el cobro del saldo" },
      { status: 500 },
    )
  }
}
