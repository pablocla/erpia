import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

const schema = z.object({
  leccionId: z.number().int().positive(),
  completada: z.boolean().optional(),
  segundosVistos: z.number().int().nonnegative().optional(),
  token: z.string().uuid().optional(),
})

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Payload inválido" }, { status: 400 })

  let jwt: { empresaId: number; userId: number; email: string } | null = null
  if (request.headers.get("authorization")?.startsWith("Bearer ")) {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response
    jwt = auth.auth
  }
  const token = parsed.data.token || request.headers.get("x-academy-token")
  if (!jwt && !token) return NextResponse.json({ error: "No autorizado" }, { status: 401 })

  const leccion = await prisma.academyLeccion.findFirst({
    where: { id: parsed.data.leccionId, ...(jwt && !token ? { empresaId: jwt.empresaId } : {}) },
    include: { modulo: { select: { cursoId: true } } },
  })
  if (!leccion) return NextResponse.json({ error: "Clase no encontrada" }, { status: 404 })

  const matricula = token
    ? await prisma.academyMatricula.findFirst({
        where: { accesoToken: token, cursoId: leccion.modulo.cursoId, empresaId: leccion.empresaId },
      })
    : await prisma.academyMatricula.findFirst({
        where: {
          empresaId: jwt?.empresaId ?? 0,
          cursoId: leccion.modulo.cursoId,
          OR: [{ usuarioId: jwt?.userId ?? 0 }, { emailAlumno: jwt?.email.toLowerCase() ?? "" }],
        },
      })

  if (!matricula || matricula.empresaId !== leccion.empresaId) {
    return NextResponse.json({ error: "Clase no encontrada" }, { status: 404 })
  }
  if (matricula.estado === "pausada_mora") {
    return NextResponse.json(
      { error: "Cuota pendiente. Regularizá tu pago para retomar el acceso.", regularizarUrl: "/academia" },
      { status: 402 },
    )
  }
  if (matricula.estado !== "activa") {
    return NextResponse.json({ error: "Tu matrícula no está activa" }, { status: 403 })
  }

  const progreso = await prisma.academyProgreso.upsert({
    where: { matriculaId_leccionId: { matriculaId: matricula.id, leccionId: leccion.id } },
    create: {
      empresaId: leccion.empresaId,
      matriculaId: matricula.id,
      leccionId: leccion.id,
      completada: parsed.data.completada ?? false,
      segundosVistos: parsed.data.segundosVistos ?? 0,
    },
    update: {
      completada: parsed.data.completada,
      segundosVistos: parsed.data.segundosVistos,
    },
  })
  return NextResponse.json(progreso)
}
