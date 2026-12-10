import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { guardAcademy } from "@/lib/academy/guard"
import { obtenerCurso } from "@/lib/academy/curso-admin"
import { detectarProveedor, VIDEO_PROVIDERS } from "@/lib/academy/video-provider"

export const dynamic = "force-dynamic"

const proveedor = z.enum(VIDEO_PROVIDERS)

const crearSchema = z.object({
  moduloId: z.number().int().positive(),
  titulo: z.string().trim().min(1).max(160),
  descripcion: z.string().trim().max(4000).optional(),
  orden: z.number().int().min(0).max(500).optional(),
  tipo: z.enum(["video", "vivo", "recurso"]).optional(),
  videoProvider: proveedor.optional(),
  videoRef: z.string().trim().max(800).optional(),
  duracionSeg: z.number().int().nonnegative().optional(),
  esPreview: z.boolean().optional(),
  fechaVivo: z.string().datetime().nullable().optional(),
  adjuntosJson: z.unknown().optional(),
})

const patchSchema = crearSchema.partial().extend({ id: z.number().int().positive() })

async function cursoPropio(empresaId: number, rawId: string) {
  const id = Number(rawId)
  if (!Number.isInteger(id) || id <= 0) return null
  return obtenerCurso(empresaId, id)
}

function resolverProveedor(videoRef?: string, videoProvider?: string) {
  if (videoProvider) return videoProvider
  if (!videoRef) return undefined
  return detectarProveedor(videoRef) ?? undefined
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const curso = await cursoPropio(auth.auth.empresaId, (await context.params).id)
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const parsed = crearSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
  const modulo = await prisma.academyModulo.findFirst({
    where: { id: parsed.data.moduloId, cursoId: curso.id, empresaId: auth.auth.empresaId },
  })
  if (!modulo) return NextResponse.json({ error: "Módulo no encontrado" }, { status: 404 })
  const leccion = await prisma.academyLeccion.create({
    data: {
      empresaId: auth.auth.empresaId,
      moduloId: modulo.id,
      titulo: parsed.data.titulo,
      descripcion: parsed.data.descripcion,
      orden: parsed.data.orden ?? 1,
      tipo: parsed.data.tipo ?? "video",
      videoProvider: resolverProveedor(parsed.data.videoRef, parsed.data.videoProvider),
      videoRef: parsed.data.videoRef,
      duracionSeg: parsed.data.duracionSeg,
      esPreview: parsed.data.esPreview ?? false,
      fechaVivo: parsed.data.fechaVivo ? new Date(parsed.data.fechaVivo) : null,
      adjuntosJson: parsed.data.adjuntosJson ?? undefined,
    },
  })
  return NextResponse.json(leccion, { status: 201 })
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const curso = await cursoPropio(auth.auth.empresaId, (await context.params).id)
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
  const leccion = await prisma.academyLeccion.findFirst({
    where: { id: parsed.data.id, empresaId: auth.auth.empresaId, modulo: { cursoId: curso.id } },
  })
  if (!leccion) return NextResponse.json({ error: "Clase no encontrada" }, { status: 404 })
  const updated = await prisma.academyLeccion.update({
    where: { id: leccion.id },
    data: {
      titulo: parsed.data.titulo,
      descripcion: parsed.data.descripcion,
      orden: parsed.data.orden,
      tipo: parsed.data.tipo,
      videoProvider: resolverProveedor(parsed.data.videoRef, parsed.data.videoProvider) ?? parsed.data.videoProvider,
      videoRef: parsed.data.videoRef,
      duracionSeg: parsed.data.duracionSeg,
      esPreview: parsed.data.esPreview,
      fechaVivo: parsed.data.fechaVivo === undefined ? undefined : parsed.data.fechaVivo ? new Date(parsed.data.fechaVivo) : null,
      adjuntosJson: parsed.data.adjuntosJson ?? undefined,
    },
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
  const leccion = await prisma.academyLeccion.findFirst({
    where: { id: body.data.id, empresaId: auth.auth.empresaId, modulo: { cursoId: curso.id } },
  })
  if (!leccion) return NextResponse.json({ error: "Clase no encontrada" }, { status: 404 })
  await prisma.academyLeccion.delete({ where: { id: leccion.id } })
  return NextResponse.json({ ok: true })
}
