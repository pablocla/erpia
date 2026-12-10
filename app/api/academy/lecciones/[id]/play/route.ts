import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { decidirReproduccion } from "@/lib/academy/player-access"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const leccionId = Number((await context.params).id)
  if (!Number.isInteger(leccionId) || leccionId <= 0) {
    return NextResponse.json({ error: "Clase no encontrada" }, { status: 404 })
  }

  let jwt: { empresaId: number; rol: string; email: string; userId: number } | null = null
  if (request.headers.get("authorization")?.startsWith("Bearer ")) {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response
    jwt = auth.auth
  }

  const leccion = await prisma.academyLeccion.findFirst({
    where: { id: leccionId, ...(jwt ? { empresaId: jwt.empresaId } : {}) },
    include: { modulo: { include: { curso: { select: { id: true, slug: true, empresaId: true } } } } },
  })

  const token = request.nextUrl.searchParams.get("token") || request.headers.get("x-academy-token")
  const matricula = token
    ? await prisma.academyMatricula.findFirst({ where: { accesoToken: token } })
    : jwt && leccion
      ? await prisma.academyMatricula.findFirst({
          where: {
            empresaId: jwt.empresaId,
            cursoId: leccion.modulo.curso.id,
            OR: [{ usuarioId: jwt.userId }, { emailAlumno: jwt.email.toLowerCase() }],
          },
        })
      : null

  const decision = decidirReproduccion({
    leccion: leccion
      ? {
          id: leccion.id,
          empresaId: leccion.empresaId,
          cursoId: leccion.modulo.curso.id,
          slug: leccion.modulo.curso.slug,
          titulo: leccion.titulo,
          esPreview: leccion.esPreview,
          videoProvider: leccion.videoProvider,
          videoRef: leccion.videoRef,
          tipo: leccion.tipo,
          fechaVivo: leccion.fechaVivo ? leccion.fechaVivo.toISOString() : null,
        }
      : null,
    matricula: matricula
      ? {
          id: matricula.id,
          empresaId: matricula.empresaId,
          cursoId: matricula.cursoId,
          estado: matricula.estado,
          emailAlumno: matricula.emailAlumno,
          nombreAlumno: matricula.nombreAlumno,
        }
      : null,
    jwt,
  })

  if (!decision.ok) {
    return NextResponse.json(
      { error: decision.error, regularizarUrl: decision.regularizarUrl },
      { status: decision.status },
    )
  }
  return NextResponse.json(decision, { headers: { "Cache-Control": "private, no-store" } })
}
