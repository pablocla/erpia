import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { z } from "zod"

/**
 * GET /api/hospitalidad/mesas — List all tables with current state
 * POST /api/hospitalidad/mesas — Create a new table
 */

const crearMesaSchema = z.object({
  salonId: z.number().int().positive(),
  numero: z.number().int().positive(),
  capacidad: z.number().int().positive().default(4),
  posX: z.number().int().optional(),
  posY: z.number().int().optional(),
})

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  const params = request.nextUrl.searchParams
  const salonId = params.get("salonId")

  const { hospitalidadService } = await import("@/lib/hospitalidad/hospitalidad-service")
  const mesas = await hospitalidadService.listarMesas(
    ctx.auth.empresaId,
    salonId ? Number(salonId) : undefined,
  )

  return NextResponse.json({ success: true, mesas })
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  const body = await request.json()
  const data = crearMesaSchema.parse(body)

  // Verify salon belongs to empresa
  const salon = await prisma.salon.findFirst({
    where: whereEmpresa(ctx.auth.empresaId, { id: data.salonId }),
  })
  if (!salon) return NextResponse.json({ error: "Salón no encontrado" }, { status: 404 })

  const { hospitalidadService } = await import("@/lib/hospitalidad/hospitalidad-service")
  const mesa = await hospitalidadService.crearMesa(data.salonId, data)

  return NextResponse.json({ success: true, mesa }, { status: 201 })
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  const body = await request.json().catch(() => null)
  const parsed = z.object({
    mesaId: z.number().int().positive(),
    estado: z.enum(["libre", "ocupada", "reservada", "cuenta_pedida"]),
  }).safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos", detalles: parsed.error.flatten() }, { status: 400 })
  }
  const { mesaId, estado } = parsed.data

  // Tenant scope: la mesa tiene que ser de un salón de la empresa de la sesión.
  const propia = await prisma.mesa.findFirst({
    where: { id: mesaId, salon: { empresaId: ctx.auth.empresaId } },
    select: { id: true },
  })
  if (!propia) return NextResponse.json({ error: "Mesa no encontrada" }, { status: 404 })

  const { hospitalidadService } = await import("@/lib/hospitalidad/hospitalidad-service")
  const mesa = await hospitalidadService.actualizarEstadoMesa(mesaId, estado)

  return NextResponse.json({ success: true, mesa })
}
