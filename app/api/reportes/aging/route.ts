import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { liquidezService } from "@/lib/reportes/liquidez-service"

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const fechaParam = request.nextUrl.searchParams.get("fechaCorte")
    const fechaCorte = fechaParam ? new Date(fechaParam) : new Date()
    if (Number.isNaN(fechaCorte.getTime())) {
      return NextResponse.json({ error: "fechaCorte inválida" }, { status: 400 })
    }
    const data = await liquidezService.getAgingCuentas(ctx.auth.empresaId, fechaCorte)
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/reportes/aging]", error)
    return NextResponse.json({ error: "No se pudo calcular el aging de cuentas" }, { status: 500 })
  }
}
