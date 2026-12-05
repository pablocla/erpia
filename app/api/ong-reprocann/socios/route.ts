import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { OngReprocannError, ongReprocannService } from "@/lib/ong-reprocann/ong-reprocann-service"

const legajoSchema = z.object({
  clienteId: z.number().int().positive(),
  nroSocio: z.string().max(60).nullable().optional(),
  reprocannCodigo: z.string().max(80).nullable().optional(),
  reprocannVencimiento: z.string().max(20).nullable().optional(),
  cupoMensualGr: z.number().positive().max(1000).nullable().optional(),
  medicoTratante: z.string().max(120).nullable().optional(),
  vinculacionOng: z.enum(["vinculado", "pendiente", "rechazado"]).optional(),
  dniVerificado: z.boolean().optional(),
  consentimientoFirmado: z.boolean().optional(),
  actaIngresoFirmada: z.boolean().optional(),
  observacionesLegales: z.string().max(1000).nullable().optional(),
})

async function handleUpsert(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  const body = await request.json().catch(() => null)
  const parsed = legajoSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos de legajo inválidos" }, { status: 400 })
  }

  try {
    const result = await ongReprocannService.upsertLegajoSocio(ctx.auth.empresaId, parsed.data)
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    if (error instanceof OngReprocannError) {
      return NextResponse.json({ error: error.message, codigo: error.codigo }, { status: error.status })
    }
    console.error("[ong-reprocann/socios]", error)
    return NextResponse.json({ error: "No se pudo guardar el legajo del socio" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  return handleUpsert(request)
}

export async function PUT(request: NextRequest) {
  return handleUpsert(request)
}
