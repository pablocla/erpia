import { type NextRequest, NextResponse } from "next/server"
import { estadosFinancierosService } from "@/lib/contabilidad/estados-financieros-service"
import { parseFechaDia } from "@/lib/contabilidad/fechas"
import { getAuthContext } from "@/lib/auth/empresa-guard"

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const { searchParams } = request.nextUrl
    const hoy = new Date()
    const desdeRaw = searchParams.get("fechaDesde")
    const hastaRaw = searchParams.get("fechaHasta")
    const fechaDesde = desdeRaw
      ? parseFechaDia(desdeRaw, false)
      : new Date(hoy.getFullYear(), 0, 1)
    const fechaHasta = hastaRaw ? parseFechaDia(hastaRaw, true) : hoy

    if (!fechaDesde || !fechaHasta) {
      return NextResponse.json({ error: "Fecha invalida. Usá YYYY-MM-DD." }, { status: 400 })
    }

    const estado = await estadosFinancierosService.generarEstadoResultados(
      fechaDesde,
      fechaHasta,
      ctx.auth.empresaId,
    )
    return NextResponse.json({ success: true, ...estado })
  } catch (error) {
    console.error("Error al generar estado de resultados:", error)
    return NextResponse.json({ error: "Error al generar estado de resultados" }, { status: 500 })
  }
}
