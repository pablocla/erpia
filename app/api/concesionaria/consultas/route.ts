import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { ConcesionariaError, concesionariaService } from "@/lib/concesionaria/concesionaria-service"

export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const lead = await concesionariaService.crearConsultaLead(auth.auth.empresaId, body)
    return NextResponse.json(lead, { status: 201 })
  } catch (error) {
    if (error instanceof ConcesionariaError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error("[POST /api/concesionaria/consultas]", error)
    return NextResponse.json({ error: "Error al crear consulta" }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const leadId = Number(body.id)
    if (!leadId) return NextResponse.json({ error: "id requerido" }, { status: 400 })
    const updated = await concesionariaService.actualizarConsultaLead(auth.auth.empresaId, leadId, body)
    return NextResponse.json(updated)
  } catch (error) {
    if (error instanceof ConcesionariaError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error("[PATCH /api/concesionaria/consultas]", error)
    return NextResponse.json({ error: "Error al actualizar consulta" }, { status: 500 })
  }
}
