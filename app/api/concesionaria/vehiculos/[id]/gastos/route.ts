import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { ConcesionariaError, concesionariaService } from "@/lib/concesionaria/concesionaria-service"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const vehiculoId = Number((await params).id)
  if (!vehiculoId) return NextResponse.json({ error: "ID inválido" }, { status: 400 })

  try {
    const body = await request.json()
    const gasto = await concesionariaService.agregarGastoUnidad(auth.auth.empresaId, {
      ...body,
      vehiculoId,
    })
    return NextResponse.json(gasto, { status: 201 })
  } catch (error) {
    if (error instanceof ConcesionariaError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error("[POST /api/concesionaria/vehiculos/[id]/gastos]", error)
    return NextResponse.json({ error: "Error al registrar gasto" }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const { searchParams } = new URL(request.url)
    const gastoId = Number(searchParams.get("gastoId"))
    if (!gastoId) return NextResponse.json({ error: "gastoId requerido" }, { status: 400 })

    const res = await concesionariaService.eliminarGastoUnidad(auth.auth.empresaId, gastoId)
    return NextResponse.json(res)
  } catch (error) {
    if (error instanceof ConcesionariaError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error("[DELETE /api/concesionaria/vehiculos/[id]/gastos]", error)
    return NextResponse.json({ error: "Error al eliminar gasto" }, { status: 500 })
  }
}
