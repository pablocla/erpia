import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { whereEmpresa } from "@/lib/auth/empresa-guard"

const cursoInclude = {
  modulos: {
    orderBy: { orden: "asc" as const },
    include: { lecciones: { orderBy: { orden: "asc" as const } } },
  },
}

export async function listarCursos(empresaId: number) {
  return prisma.academyCurso.findMany({
    where: whereEmpresa(empresaId) as Prisma.AcademyCursoWhereInput,
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { _count: { select: { matriculas: true, modulos: true } } },
  })
}

export async function obtenerCurso(empresaId: number, id: number) {
  return prisma.academyCurso.findFirst({
    where: whereEmpresa(empresaId, { id }) as Prisma.AcademyCursoWhereInput,
    include: cursoInclude,
  })
}

export async function obtenerMatricula(empresaId: number, id: number) {
  return prisma.academyMatricula.findFirst({
    where: whereEmpresa(empresaId, { id }) as Prisma.AcademyMatriculaWhereInput,
    include: {
      curso: { select: { id: true, titulo: true, slug: true, comisionAfiliadoPct: true } },
      progresos: { select: { leccionId: true, completada: true, segundosVistos: true } },
    },
  })
}

export async function listarMatriculas(empresaId: number) {
  return prisma.academyMatricula.findMany({
    where: whereEmpresa(empresaId) as Prisma.AcademyMatriculaWhereInput,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { curso: { select: { id: true, titulo: true, slug: true, comisionAfiliadoPct: true } } },
  })
}
