import { type NextRequest, NextResponse } from "next/server"
import { estadosFinancierosService } from "@/lib/contabilidad/estados-financieros-service"
import { parseFechaDia } from "@/lib/contabilidad/fechas"
import { getAuthContext } from "@/lib/auth/empresa-guard"

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const corteRaw = request.nextUrl.searchParams.get("fechaCorte")
    const fechaCorte = corteRaw ? parseFechaDia(corteRaw, true) : new Date()
    if (!fechaCorte) {
      return NextResponse.json({ error: "fechaCorte invalida. Usá YYYY-MM-DD." }, { status: 400 })
    }

    const balance = await estadosFinancierosService.generarBalanceGeneral(fechaCorte, ctx.auth.empresaId)
    return NextResponse.json({ success: true, ...balance })
  } catch (error) {
    console.error("Error al generar balance general:", error)
    return NextResponse.json({ error: "Error al generar balance general" }, { status: 500 })
  }
}
