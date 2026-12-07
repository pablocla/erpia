import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { concesionariaService } from "@/lib/concesionaria/concesionaria-service"

export async function GET(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const data = await concesionariaService.getResumenConsolidado(auth.auth.empresaId)
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/concesionaria/resumen]", error)
    return NextResponse.json({ error: "No se pudo cargar el resumen de concesionaria" }, { status: 500 })
  }
}
