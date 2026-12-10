import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { crearCheckoutCurso } from "@/lib/academy/checkout-service"

export const dynamic = "force-dynamic"

const schema = z.object({
  nombre: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  telefono: z.string().trim().max(40).optional(),
  moneda: z.enum(["ARS", "USD"]),
  cuotas: z.number().int().min(1).max(24).optional(),
  referidoCodigo: z.string().trim().max(80).optional(),
})

export async function POST(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: "Revisá nombre, email y moneda" }, { status: 400 })
  }
  const result = await crearCheckoutCurso({
    slug,
    nombre: parsed.data.nombre,
    email: parsed.data.email,
    telefono: parsed.data.telefono,
    moneda: parsed.data.moneda,
    cuotas: parsed.data.cuotas ?? 1,
    referidoCodigo: parsed.data.referidoCodigo,
    origin: request.nextUrl.origin,
  })
  if (!result.ok) {
    return NextResponse.json({ error: result.error, matriculaId: "matriculaId" in result ? result.matriculaId : undefined }, { status: result.status })
  }
  return NextResponse.json(result, { status: result.idempotent ? 200 : 201 })
}
