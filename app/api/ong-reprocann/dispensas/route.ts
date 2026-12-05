import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { OngReprocannError, ongReprocannService } from "@/lib/ong-reprocann/ong-reprocann-service"

const dispensaSchema = z.object({
  clienteId: z.number().int().positive(),
  gramos: z.number().positive().max(500),
  cepa: z.string().min(1).max(120),
  lote: z.string().max(80).nullable().optional(),
  aporteArs: z.number().min(0).optional(),
  medioPago: z.string().max(40).nullable().optional(),
  notas: z.string().max(500).nullable().optional(),
})

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  const body = await request.json().catch(() => null)
  const parsed = dispensaSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos de dispensa inválidos" }, { status: 400 })
  }

  try {
    const result = await ongReprocannService.registrarDispensa(ctx.auth.empresaId, parsed.data)
    return NextResponse.json({ success: true, ...result }, { status: 201 })
  } catch (error) {
    if (error instanceof OngReprocannError) {
      return NextResponse.json({ error: error.message, codigo: error.codigo }, { status: error.status })
    }
    console.error("[POST /api/ong-reprocann/dispensas]", error)
    return NextResponse.json({ error: "No se pudo registrar la dispensa" }, { status: 500 })
  }
}
