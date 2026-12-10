import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { guardAcademy } from "@/lib/academy/guard"
import { obtenerCurso } from "@/lib/academy/curso-admin"

export const dynamic = "force-dynamic"

const patchSchema = z.object({
  titulo: z.string().trim().min(2).max(160).optional(),
  subtitulo: z.string().trim().max(200).nullable().optional(),
  descripcion: z.string().trim().max(8000).nullable().optional(),
  portadaUrl: z.string().url().nullable().optional(),
  trailerProvider: z.string().max(40).nullable().optional(),
  trailerRef: z.string().max(500).nullable().optional(),
  precioArs: z.number().nonnegative().optional(),
  precioUsd: z.number().nonnegative().optional(),
  cuotasMax: z.number().int().min(1).max(24).optional(),
  monedaDefault: z.enum(["ARS", "USD"]).optional(),
  estado: z.enum(["borrador", "publicado", "archivado"]).optional(),
  herramientaEmbebida: z.enum(["tasar", "calcular-precio", "ninguna"]).optional(),
  comisionAfiliadoPct: z.number().min(0).max(80).optional(),
  pixelId: z.string().max(80).nullable().optional(),
  brandingJson: z.object({
    logoUrl: z.string().nullable().optional(),
    colorPrimario: z.string().max(20).optional(),
    nombreAcademia: z.string().max(80).optional(),
    customDomain: z.string().max(120).nullable().optional(),
  }).optional(),
})

function idDe(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await guardAcademy(request, false)
  if (!auth.ok) return auth.response
  const id = idDe((await context.params).id)
  if (!id) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const curso = await obtenerCurso(auth.auth.empresaId, id)
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  return NextResponse.json(curso)
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const id = idDe((await context.params).id)
  if (!id) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const curso = await obtenerCurso(auth.auth.empresaId, id)
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload inválido", detalles: parsed.error.flatten() }, { status: 400 })
  }
  const updated = await prisma.academyCurso.update({
    where: { id: curso.id },
    data: parsed.data,
  })
  return NextResponse.json(updated)
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const id = idDe((await context.params).id)
  if (!id) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const curso = await obtenerCurso(auth.auth.empresaId, id)
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const alumnos = await prisma.academyMatricula.count({ where: { cursoId: curso.id, empresaId: auth.auth.empresaId } })
  if (alumnos > 0) {
    const archived = await prisma.academyCurso.update({ where: { id: curso.id }, data: { estado: "archivado" } })
    return NextResponse.json({ archivado: true, curso: archived })
  }
  await prisma.academyCurso.delete({ where: { id: curso.id } })
  return NextResponse.json({ ok: true })
}
