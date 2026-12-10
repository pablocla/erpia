import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { proyectarLeccionPublica } from "@/lib/academy/paywall"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params
  let jwt: { empresaId: number; rol: string; email: string; userId: number } | null = null
  if (request.headers.get("authorization")?.startsWith("Bearer ")) {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response
    jwt = auth.auth
  }
  const token = request.nextUrl.searchParams.get("token") || request.headers.get("x-academy-token")
  if (!jwt && !token) {
    return NextResponse.json({ error: "Necesitás el link de acceso o iniciar sesión" }, { status: 401 })
  }

  const curso = await prisma.academyCurso.findFirst({
    where: { slug, estado: "publicado", ...(jwt ? { empresaId: jwt.empresaId } : {}) },
    include: {
      modulos: { orderBy: { orden: "asc" }, include: { lecciones: { orderBy: { orden: "asc" } } } },
    },
  })
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })

  const matricula = token
    ? await prisma.academyMatricula.findFirst({ where: { accesoToken: token, cursoId: curso.id, empresaId: curso.empresaId } })
    : await prisma.academyMatricula.findFirst({
        where: {
          empresaId: curso.empresaId,
          cursoId: curso.id,
          OR: [{ usuarioId: jwt?.userId ?? 0 }, { emailAlumno: jwt?.email.toLowerCase() ?? "" }],
        },
      })

  if (token && !matricula) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  if (!matricula) return NextResponse.json({ error: "Necesitás una matrícula activa" }, { status: 401 })
  if (matricula.empresaId !== curso.empresaId) {
    return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  }
  if (matricula.estado === "pausada_mora") {
    return NextResponse.json(
      {
        error: "Cuota pendiente. Regularizá tu pago para retomar el acceso.",
        regularizarUrl: `/academia/${curso.slug}?regularizar=1`,
      },
      { status: 402 },
    )
  }
  if (matricula.estado !== "activa") {
    return NextResponse.json({ error: "Tu matrícula no está activa" }, { status: 403 })
  }

  const progresos = await prisma.academyProgreso.findMany({
    where: { matriculaId: matricula.id, empresaId: curso.empresaId },
  })
  const vistos = new Set(progresos.filter((p) => p.completada).map((p) => p.leccionId))
  const total = curso.modulos.reduce((acc, modulo) => acc + modulo.lecciones.length, 0)
  const completadas = curso.modulos.reduce(
    (acc, modulo) => acc + modulo.lecciones.filter((leccion) => vistos.has(leccion.id)).length,
    0,
  )

  return NextResponse.json({
    slug: curso.slug,
    titulo: curso.titulo,
    herramientaEmbebida: curso.herramientaEmbebida,
    branding: curso.brandingJson,
    alumno: { nombre: matricula.nombreAlumno, email: matricula.emailAlumno },
    progresoPct: total === 0 ? 0 : Math.round((completadas / total) * 100),
    modulos: curso.modulos.map((modulo) => ({
      id: modulo.id,
      titulo: modulo.titulo,
      orden: modulo.orden,
      lecciones: modulo.lecciones.map((leccion) => ({
        ...proyectarLeccionPublica({ ...leccion, esPreview: true }),
        esPreview: leccion.esPreview,
        completada: vistos.has(leccion.id),
        videoRef: leccion.videoRef,
        videoProvider: leccion.videoProvider,
      })),
    })),
  })
}
