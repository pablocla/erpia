import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { guardAcademy } from "@/lib/academy/guard"
import { obtenerCurso } from "@/lib/academy/curso-admin"

export const dynamic = "force-dynamic"

const crearSchema = z.object({
  titulo: z.string().trim().min(1).max(160),
  orden: z.number().int().min(0).max(500).optional(),
})

const patchSchema = z.object({
  id: z.number().int().positive(),
  titulo: z.string().trim().min(1).max(160).optional(),
  orden: z.number().int().min(0).max(500).optional(),
})

async function cursoPropio(empresaId: number, rawId: string) {
  const id = Number(rawId)
  if (!Number.isInteger(id) || id <= 0) return null
  return obtenerCurso(empresaId, id)
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const curso = await cursoPropio(auth.auth.empresaId, (await context.params).id)
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const parsed = crearSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
  const modulo = await prisma.academyModulo.create({
    data: {
      empresaId: auth.auth.empresaId,
      cursoId: curso.id,
      titulo: parsed.data.titulo,
      orden: parsed.data.orden ?? curso.modulos.length + 1,
    },
  })
  return NextResponse.json(modulo, { status: 201 })
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const curso = await cursoPropio(auth.auth.empresaId, (await context.params).id)
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
  const modulo = await prisma.academyModulo.findFirst({
    where: { id: parsed.data.id, cursoId: curso.id, empresaId: auth.auth.empresaId },
  })
  if (!modulo) return NextResponse.json({ error: "Módulo no encontrado" }, { status: 404 })
  const updated = await prisma.academyModulo.update({
    where: { id: modulo.id },
    data: { titulo: parsed.data.titulo, orden: parsed.data.orden },
  })
  return NextResponse.json(updated)
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const curso = await cursoPropio(auth.auth.empresaId, (await context.params).id)
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const body = z.object({ id: z.number().int().positive() }).safeParse(await request.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
  const modulo = await prisma.academyModulo.findFirst({
    where: { id: body.data.id, cursoId: curso.id, empresaId: auth.auth.empresaId },
  })
  if (!modulo) return NextResponse.json({ error: "Módulo no encontrado" }, { status: 404 })
  await prisma.academyModulo.delete({ where: { id: modulo.id } })
  return NextResponse.json({ ok: true })
}
