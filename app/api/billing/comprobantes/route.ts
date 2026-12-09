import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { listarComprobantesSuscripcion } from "@/lib/billing/comprobantes-suscripcion"

/** GET /api/billing/comprobantes — "Mis comprobantes de suscripción" (solo la empresa del usuario) */
export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response
  try {
    const comprobantes = await listarComprobantesSuscripcion(ctx.auth.empresaId)
    return NextResponse.json({ comprobantes })
  } catch (e) {
    console.error("[billing/comprobantes]", e)
    return NextResponse.json({ error: "No se pudieron cargar los comprobantes" }, { status: 500 })
  }
}
