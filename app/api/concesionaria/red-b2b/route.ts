import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { concesionariaService } from "@/lib/concesionaria/concesionaria-service"

export async function GET(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const items = await concesionariaService.listarRedB2BColegas(auth.auth.empresaId)
    return NextResponse.json({ items })
  } catch (error) {
    console.error("[GET /api/concesionaria/red-b2b]", error)
    return NextResponse.json({ error: "Error al consultar la red de colegas" }, { status: 500 })
  }
}
