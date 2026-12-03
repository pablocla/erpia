import { type NextRequest, NextResponse } from "next/server"
import { AsientoService } from "@/lib/contabilidad/asiento-service"
import { estadosFinancierosService } from "@/lib/contabilidad/estados-financieros-service"
import { balanceGeneralACsv, estadoResultadosACsv } from "@/lib/contabilidad/informe-csv"
import { isoDia, parseFechaDia } from "@/lib/contabilidad/fechas"
import { getAuthContext } from "@/lib/auth/empresa-guard"

function csvResponse(csv: string, filename: string) {
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  })
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const searchParams = request.nextUrl.searchParams
    const tipo = searchParams.get("tipo") ?? "diario"
    const desdeRaw = searchParams.get("fechaDesde") ?? searchParams.get("desde")
    const hastaRaw = searchParams.get("fechaHasta") ?? searchParams.get("hasta")
    const corteRaw = searchParams.get("fechaCorte") ?? hastaRaw
    const cuenta = searchParams.get("cuenta") ?? ""
    const empresaId = ctx.auth.empresaId
    const asientoService = new AsientoService()

    if (tipo === "balance") {
      const csv = await asientoService.exportarBalanceSumasCSV(empresaId)
      return csvResponse(csv, `sumas-y-saldos-${isoDia(new Date())}.csv`)
    }

    if (tipo === "balance-general") {
      const fechaCorte = corteRaw ? parseFechaDia(corteRaw, true) : new Date()
      if (!fechaCorte) {
        return NextResponse.json({ error: "fechaCorte invalida. Usá YYYY-MM-DD." }, { status: 400 })
      }
      const balance = await estadosFinancierosService.generarBalanceGeneral(fechaCorte, empresaId)
      return csvResponse(balanceGeneralACsv(balance), `balance-general-${isoDia(fechaCorte)}.csv`)
    }

    if (tipo === "estado-resultados") {
      const fechaDesde = desdeRaw ? parseFechaDia(desdeRaw, false) : null
      const fechaHasta = hastaRaw ? parseFechaDia(hastaRaw, true) : null
      if (!fechaDesde || !fechaHasta) {
        return NextResponse.json({ error: "fechaDesde y fechaHasta son requeridos (YYYY-MM-DD)" }, { status: 400 })
      }
      const estado = await estadosFinancierosService.generarEstadoResultados(fechaDesde, fechaHasta, empresaId)
      return csvResponse(
        estadoResultadosACsv(estado),
        `estado-resultados-${isoDia(fechaDesde)}-${isoDia(fechaHasta)}.csv`,
      )
    }

    const fechaDesde = desdeRaw ? parseFechaDia(desdeRaw, false) : null
    const fechaHasta = hastaRaw ? parseFechaDia(hastaRaw, true) : null
    if (!fechaDesde || !fechaHasta) {
      return NextResponse.json({ error: "fechaDesde y fechaHasta son requeridos (YYYY-MM-DD)" }, { status: 400 })
    }

    if (tipo === "mayor") {
      if (!cuenta) {
        return NextResponse.json({ error: "cuenta es requerida para el libro mayor" }, { status: 400 })
      }
      const csv = await asientoService.exportarLibroMayorCSV(cuenta, fechaDesde, fechaHasta, empresaId)
      return csvResponse(csv, `libro-mayor-${cuenta}-${isoDia(fechaDesde)}-${isoDia(fechaHasta)}.csv`)
    }

    const csv = await asientoService.exportarAsientosCSV(fechaDesde, fechaHasta, empresaId)
    return csvResponse(csv, `libro-diario-${isoDia(fechaDesde)}-${isoDia(fechaHasta)}.csv`)
  } catch (error) {
    console.error("Error al exportar CSV:", error)
    return NextResponse.json({ error: "Error al exportar CSV" }, { status: 500 })
  }
}
