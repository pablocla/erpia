import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { MembresiaCobroError, membresiasService } from "@/lib/membresias/membresias-service"
import { z } from "zod"

const cobrarSchema = z.object({
  monto: z.number().positive(),
  medio: z.enum(["efectivo", "transferencia", "otro"]).default("efectivo"),
})

/**
 * POST /api/membresias/[id]/cobrar
 * Registra el cobro manual de la cuota en la caja abierta.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const { id } = await params
    const membresiaId = Number(id)
    if (!Number.isInteger(membresiaId) || membresiaId <= 0) {
      return NextResponse.json({ error: "ID inválido" }, { status: 400 })
    }

    const body = await request.json().catch(() => null)
    const parsed = cobrarSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 })
    }

    const result = await membresiasService.cobrarCuota(ctx.auth.empresaId, membresiaId, parsed.data)
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    if (error instanceof MembresiaCobroError) {
      return NextResponse.json({ error: error.message, codigo: error.codigo }, { status: error.status })
    }
    console.error("Error al cobrar cuota:", error)
    return NextResponse.json({ error: "No se pudo registrar el cobro" }, { status: 500 })
  }
}
