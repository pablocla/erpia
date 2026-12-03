import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { historiaClinicaService } from "@/lib/historia-clinica/historia-clinica-service"
import { prisma } from "@/lib/prisma"
import { z } from "zod"

/**
 * Lista blanca de campos editables del paciente. `.strict()` rechaza cualquier otra clave
 * (clienteId, id, consultas, relaciones anidadas...) => 400.
 */
const actualizarPacienteSchema = z
  .object({
    nombre: z.string().min(1).max(200).optional(),
    especie: z.string().max(100).optional(),
    raza: z.string().max(100).optional(),
    sexo: z.string().max(20).optional(),
    peso: z.number().nonnegative().optional(),
    notas: z.string().max(5000).optional(),
    activo: z.boolean().optional(),
  })
  .strict()

/**
 * GET /api/historia-clinica/[id] — Get patient detail + full history
 * PATCH /api/historia-clinica/[id] — Update patient data
 * DELETE /api/historia-clinica/[id] — Deactivate patient (soft delete)
 */

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const { id } = await params
    const pacienteId = Number(id)
    if (isNaN(pacienteId)) return NextResponse.json({ error: "ID inválido" }, { status: 400 })

    // ── TENANT ISOLATION: verify patient belongs to this empresa via client ──
    const paciente = await prisma.paciente.findFirst({
      where: { id: pacienteId, cliente: { empresaId: ctx.auth.empresaId } },
      include: {
        cliente: true,
        consultas: {
          orderBy: { fecha: "desc" },
          take: 20,
        },
      },
    })
    if (!paciente) return NextResponse.json({ error: "Paciente no encontrado" }, { status: 404 })

    // Full consultation history
    const consultas = await historiaClinicaService.listarConsultas(pacienteId, 1, 100)

    return NextResponse.json({ ...paciente, historialConsultas: consultas.consultas })
  } catch (error) {
    console.error("Error al obtener paciente:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const { id } = await params
    const pacienteId = Number(id)
    if (isNaN(pacienteId)) return NextResponse.json({ error: "ID inválido" }, { status: 400 })

    // ── TENANT ISOLATION: verify patient belongs to this empresa via client ──
    const existing = await prisma.paciente.findFirst({
      where: { id: pacienteId, cliente: { empresaId: ctx.auth.empresaId } },
      select: { id: true },
    })
    if (!existing) return NextResponse.json({ error: "Paciente no encontrado" }, { status: 404 })

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Body inválido" }, { status: 400 })
    }
    const parsed = actualizarPacienteSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Body inválido" }, { status: 400 })
    }

    const paciente = await historiaClinicaService.actualizarPaciente(existing.id, parsed.data)
    return NextResponse.json(paciente)
  } catch (error: any) {
    if (error.message?.includes("no encontrado")) {
      return NextResponse.json({ error: error.message }, { status: 404 })
    }
    console.error("Error al actualizar paciente:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const { id } = await params
    const pacienteId = Number(id)
    if (isNaN(pacienteId)) return NextResponse.json({ error: "ID inválido" }, { status: 400 })

    // ── TENANT ISOLATION ──
    const paciente = await prisma.paciente.findFirst({
      where: { id: pacienteId, cliente: { empresaId: ctx.auth.empresaId } },
    })
    if (!paciente) return NextResponse.json({ error: "Paciente no encontrado" }, { status: 404 })

    await prisma.paciente.update({
      where: { id: paciente.id },
      data: { activo: false },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error al desactivar paciente:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
