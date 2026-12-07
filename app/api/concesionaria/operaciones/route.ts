import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { ConcesionariaError, concesionariaService } from "@/lib/concesionaria/concesionaria-service"

export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const res = await concesionariaService.registrarOperacion(auth.auth.empresaId, body)
    return NextResponse.json(res, { status: 201 })
  } catch (error) {
    if (error instanceof ConcesionariaError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error("[POST /api/concesionaria/operaciones]", error)
    return NextResponse.json({ error: "Error al registrar operación" }, { status: 500 })
  }
}
