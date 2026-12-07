import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { ConcesionariaError, concesionariaService } from "@/lib/concesionaria/concesionaria-service"

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const vehiculoId = Number((await params).id)
  if (!vehiculoId) return NextResponse.json({ error: "ID inválido" }, { status: 400 })

  try {
    const body = await request.json()
    const ficha = await concesionariaService.upsertFichaVehiculo(auth.auth.empresaId, vehiculoId, body)
    return NextResponse.json(ficha)
  } catch (error) {
    if (error instanceof ConcesionariaError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error("[PUT /api/concesionaria/vehiculos/[id]/ficha]", error)
    return NextResponse.json({ error: "Error al guardar ficha del vehículo" }, { status: 500 })
  }
}
