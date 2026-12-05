import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { clubCanabicoService } from "@/lib/club-canabico/club-canabico-service"

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const data = await clubCanabicoService.getResumenConsolidado(ctx.auth.empresaId)
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/club-canabico/resumen]", error)
    return NextResponse.json({ error: "No se pudo cargar el panel del club" }, { status: 500 })
  }
}
