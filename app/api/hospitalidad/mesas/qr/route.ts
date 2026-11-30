import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { listarQrMesas } from "@/lib/hospitalidad/comanda-mesa-service"

/** GET /api/hospitalidad/mesas/qr — links de carta QR por mesa de la empresa del token. */
export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response
  const mesas = await listarQrMesas(ctx.auth.empresaId)
  return NextResponse.json({ success: true, empresaId: ctx.auth.empresaId, mesas })
}
