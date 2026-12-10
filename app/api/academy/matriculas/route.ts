import { randomUUID } from "node:crypto"
import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { guardAcademy } from "@/lib/academy/guard"
import { listarMatriculas, obtenerMatricula } from "@/lib/academy/curso-admin"

export const dynamic = "force-dynamic"

const altaSchema = z.object({
  cursoId: z.number().int().positive(),
  nombreAlumno: z.string().trim().min(2).max(120),
  emailAlumno: z.string().trim().email(),
  telefono: z.string().trim().max(40).optional(),
  cuotasTotales: z.number().int().min(1).max(24).optional(),
  montoTotal: z.number().nonnegative().optional(),
  moneda: z.enum(["ARS", "USD"]).optional(),
  referidoCodigo: z.string().trim().max(80).optional(),
  estado: z.enum(["activa", "pendiente_pago", "pausada_mora", "cancelada"]).optional(),
})

const patchSchema = z.object({
  id: z.number().int().positive(),
  estado: z.enum(["activa", "pendiente_pago", "pausada_mora", "cancelada"]).optional(),
  cuotasPagas: z.number().int().min(0).max(24).optional(),
  referidoCodigo: z.string().trim().max(80).nullable().optional(),
})

export async function GET(request: NextRequest) {
  const auth = await guardAcademy(request, false)
  if (!auth.ok) return auth.response
  const id = Number(request.nextUrl.searchParams.get("id"))
  if (Number.isInteger(id) && id > 0) {
    const una = await obtenerMatricula(auth.auth.empresaId, id)
    if (!una) return NextResponse.json({ error: "Matrícula no encontrada" }, { status: 404 })
    return NextResponse.json(una)
  }
  return NextResponse.json(await listarMatriculas(auth.auth.empresaId))
}

export async function POST(request: NextRequest) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const parsed = altaSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
  const curso = await prisma.academyCurso.findFirst({
    where: { id: parsed.data.cursoId, empresaId: auth.auth.empresaId },
  })
  if (!curso) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 })
  const matricula = await prisma.academyMatricula.create({
    data: {
      empresaId: auth.auth.empresaId,
      cursoId: curso.id,
      nombreAlumno: parsed.data.nombreAlumno,
      emailAlumno: parsed.data.emailAlumno.trim().toLowerCase(),
      telefono: parsed.data.telefono,
      estado: parsed.data.estado ?? "activa",
      cuotasTotales: parsed.data.cuotasTotales ?? 1,
      cuotasPagas: parsed.data.estado === "activa" ? 1 : 0,
      montoTotal: parsed.data.montoTotal ?? Number(curso.precioArs),
      moneda: parsed.data.moneda ?? "ARS",
      referidoCodigo: parsed.data.referidoCodigo,
      paymentProvider: "manual",
      accesoToken: randomUUID(),
    },
  })
  return NextResponse.json(matricula, { status: 201 })
}

export async function PATCH(request: NextRequest) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
  const actual = await obtenerMatricula(auth.auth.empresaId, parsed.data.id)
  if (!actual) return NextResponse.json({ error: "Matrícula no encontrada" }, { status: 404 })
  const updated = await prisma.academyMatricula.update({
    where: { id: actual.id },
    data: {
      estado: parsed.data.estado,
      cuotasPagas: parsed.data.cuotasPagas,
      referidoCodigo: parsed.data.referidoCodigo,
    },
  })
  return NextResponse.json(updated)
}
