import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkRateLimit } from "@/lib/auth/rate-limiter"
import { concesionariaService } from "@/lib/concesionaria/concesionaria-service"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ empresaId: string }> },
) {
  const empresaId = Number((await params).empresaId)
  if (!empresaId) return NextResponse.json({ error: "Agencia inválida" }, { status: 400 })

  const limitResponse = checkRateLimit(request, `public-agencia-lead-${empresaId}`, 15, 60_000)
  if (limitResponse) return limitResponse

  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { id: true },
  })
  if (!empresa) return NextResponse.json({ error: "Agencia no encontrada" }, { status: 404 })

  try {
    const body = await request.json()
    if (!body.nombre || typeof body.nombre !== "string") {
      return NextResponse.json({ error: "Ingresá tu nombre" }, { status: 400 })
    }
    if (!body.telefono && !body.email) {
      return NextResponse.json({ error: "Dejanos tu teléfono o email para responderte" }, { status: 400 })
    }

    await concesionariaService.crearConsultaLead(empresaId, {
      vehiculoId: body.vehiculoId ? Number(body.vehiculoId) : null,
      nombre: body.nombre,
      telefono: body.telefono ? String(body.telefono) : undefined,
      email: body.email ? String(body.email) : undefined,
      canal: "vitrina",
      estado: "nuevo",
      notas: body.notas ? String(body.notas) : "Consulta desde vitrina pública",
    })

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("[POST /api/public/agencia/[empresaId]/consulta]", error)
    return NextResponse.json({ error: "No se pudo enviar la consulta" }, { status: 500 })
  }
}
