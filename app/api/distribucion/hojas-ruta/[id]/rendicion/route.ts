import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { logError } from "@/lib/monitoring/error-logger"
import { cerrarRendicionHoja, rendicionHojaSchema } from "@/lib/distribucion/rendicion-hoja"

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID invalido" }, { status: 400 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = rendicionHojaSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos", detalles: parsed.error.flatten() }, { status: 400 })
  }

  try {
    const result = await cerrarRendicionHoja({
      empresaId: auth.auth.empresaId,
      hojaId: id,
      body: parsed.data,
    })
    if (!result.ok) return NextResponse.json(result.body, { status: result.status })
    return NextResponse.json(result.data)
  } catch (error) {
    logError("api/distribucion/hojas-ruta/[id]/rendicion:POST", error, request)
    return NextResponse.json({ error: "No se pudo cerrar la rendición" }, { status: 500 })
  }
}
