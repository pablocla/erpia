import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { liquidezService } from "@/lib/reportes/liquidez-service"

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const data = await liquidezService.getCashFlowProyectado(ctx.auth.empresaId)
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/reportes/cash-flow]", error)
    return NextResponse.json({ error: "No se pudo proyectar el cash flow" }, { status: 500 })
  }
}
