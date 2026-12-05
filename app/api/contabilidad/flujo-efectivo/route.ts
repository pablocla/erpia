import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { liquidezService } from "@/lib/reportes/liquidez-service"

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const ahora = new Date()
    const defaultDesde = new Date(ahora.getFullYear(), ahora.getMonth(), 1)
    const desdeParam = request.nextUrl.searchParams.get("desde")
    const hastaParam = request.nextUrl.searchParams.get("hasta")

    const desde = desdeParam ? new Date(`${desdeParam}T00:00:00.000Z`) : defaultDesde
    const hasta = hastaParam ? new Date(`${hastaParam}T23:59:59.999Z`) : ahora

    if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) {
      return NextResponse.json({ error: "Rango de fechas inválido" }, { status: 400 })
    }

    const data = await liquidezService.getEstadoFlujoEfectivo(ctx.auth.empresaId, desde, hasta)
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/contabilidad/flujo-efectivo]", error)
    return NextResponse.json(
      { error: "No se pudo generar el Estado de Flujo de Efectivo" },
      { status: 500 },
    )
  }
}
