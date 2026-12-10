import { type NextRequest, NextResponse } from "next/server"

import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { guardAcademy } from "@/lib/academy/guard"
import { listarCursos } from "@/lib/academy/curso-admin"

export const dynamic = "force-dynamic"

const crearSchema = z.object({
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  titulo: z.string().trim().min(2).max(160),
  subtitulo: z.string().trim().max(200).optional(),
  descripcion: z.string().trim().max(8000).optional(),
  precioArs: z.number().nonnegative().optional(),
  precioUsd: z.number().nonnegative().optional(),
  cuotasMax: z.number().int().min(1).max(24).optional(),
  monedaDefault: z.enum(["ARS", "USD"]).optional(),
  herramientaEmbebida: z.enum(["tasar", "calcular-precio", "ninguna"]).optional(),
  comisionAfiliadoPct: z.number().min(0).max(80).optional(),
  estado: z.enum(["borrador", "publicado", "archivado"]).optional(),
})

export async function GET(request: NextRequest) {
  const auth = await guardAcademy(request, false)
  if (!auth.ok) return auth.response
  const cursos = await listarCursos(auth.auth.empresaId)
  return NextResponse.json(cursos)
}

export async function POST(request: NextRequest) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const parsed = crearSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload inválido", detalles: parsed.error.flatten() }, { status: 400 })
  }
  const data = parsed.data
  try {
    const curso = await prisma.academyCurso.create({
      data: {
        empresaId: auth.auth.empresaId,
        slug: data.slug,
        titulo: data.titulo,
        subtitulo: data.subtitulo,
        descripcion: data.descripcion,
        precioArs: data.precioArs ?? 0,
        precioUsd: data.precioUsd ?? 0,
        cuotasMax: data.cuotasMax ?? 1,
        monedaDefault: data.monedaDefault ?? "ARS",
        herramientaEmbebida: data.herramientaEmbebida ?? "ninguna",
        comisionAfiliadoPct: data.comisionAfiliadoPct ?? 20,
        estado: data.estado ?? "borrador",
      },
    })
    return NextResponse.json(curso, { status: 201 })
  } catch {
    return NextResponse.json({ error: "Ese slug ya está usado" }, { status: 409 })
  }
}
