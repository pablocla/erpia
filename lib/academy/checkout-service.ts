import { randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { iniciarCobroAcademy } from "@/lib/academy/cobro"
import { DEMO_AUTOS_SLUG } from "@/lib/academy/demo-autos"
import { referenciaAcademy } from "@/lib/academy/external-ref"

export type CheckoutInput = {
  slug: string
  nombre: string
  email: string
  telefono?: string | null
  moneda: "ARS" | "USD"
  cuotas: number
  referidoCodigo?: string | null
  origin: string
}

export async function crearCheckoutCurso(input: CheckoutInput) {
  const email = input.email.trim().toLowerCase()
  const nombre = input.nombre.trim()
  if (!nombre || !email.includes("@")) {
    return { ok: false as const, status: 400, error: "Nombre y email son obligatorios" }
  }

  const curso = await prisma.academyCurso.findFirst({
    where: { slug: input.slug, estado: "publicado" },
  })
  if (!curso) {
    if (input.slug === DEMO_AUTOS_SLUG) {
      return {
        ok: false as const,
        status: 503,
        error: "El curso demo todavía no está sembrado en la base. La landing se puede mostrar igual.",
      }
    }
    return { ok: false as const, status: 404, error: "Curso no encontrado" }
  }

  const cuotas = Math.min(Math.max(1, input.cuotas || 1), Math.max(1, curso.cuotasMax))
  const precio = input.moneda === "USD" ? Number(curso.precioUsd) : Number(curso.precioArs)
  if (!Number.isFinite(precio) || precio <= 0) {
    return { ok: false as const, status: 400, error: "Ese curso no tiene precio en la moneda elegida" }
  }

  const referido = input.referidoCodigo?.trim() || null
  const existente = await prisma.academyMatricula.findFirst({
    where: {
      empresaId: curso.empresaId,
      cursoId: curso.id,
      emailAlumno: email,
      estado: "pendiente_pago",
    },
    orderBy: { id: "desc" },
  })

  if (existente?.externalPaymentId?.startsWith("checkout:")) {
    return {
      ok: true as const,
      idempotent: true,
      matriculaId: existente.id,
      externalReference: referenciaAcademy(curso.empresaId, existente.id),
      checkoutUrl: null as string | null,
      accesoToken: existente.accesoToken,
    }
  }

  const matricula =
    existente ??
    (await prisma.academyMatricula.create({
      data: {
        empresaId: curso.empresaId,
        cursoId: curso.id,
        emailAlumno: email,
        nombreAlumno: nombre,
        telefono: input.telefono?.trim() || null,
        estado: "pendiente_pago",
        cuotasTotales: cuotas,
        cuotasPagas: 0,
        montoTotal: precio,
        moneda: input.moneda,
        referidoCodigo: referido,
        paymentProvider: input.moneda === "USD" ? "stripe" : "mercadopago",
        accesoToken: randomUUID(),
      },
    }))

  const externalReference = referenciaAcademy(curso.empresaId, matricula.id)
  const successUrl = `${input.origin}/academia/${curso.slug}/campus?token=${matricula.accesoToken ?? ""}`
  const cancelUrl = `${input.origin}/academia/${curso.slug}?pago=cancelado`
  const cobro = await iniciarCobroAcademy({
    empresaId: curso.empresaId,
    moneda: input.moneda,
    monto: precio,
    titulo: curso.titulo,
    externalReference,
    email,
    successUrl,
    cancelUrl,
  })

  if (!cobro.ok) {
    return { ok: false as const, status: cobro.status, error: cobro.error, matriculaId: matricula.id }
  }

  await prisma.academyMatricula.update({
    where: { id: matricula.id },
    data: { externalPaymentId: `checkout:${cobro.paymentId}` },
  })

  return {
    ok: true as const,
    idempotent: false,
    matriculaId: matricula.id,
    externalReference,
    checkoutUrl: cobro.url,
    accesoToken: matricula.accesoToken,
  }
}
