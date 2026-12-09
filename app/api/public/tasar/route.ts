import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { checkRateLimit } from "@/lib/auth/rate-limiter"
import { tasarVehiculoMercado } from "@/lib/concesionaria/meli-autos-service"

const maxYear = new Date().getFullYear() + 1

const tasarSchema = z.object({
  marca: z.string().trim().min(2, "Ingresá la marca").max(60),
  modelo: z.string().trim().min(1, "Ingresá el modelo").max(80),
  anio: z.coerce.number().int().min(1980, "Año inválido").max(maxYear, "Año inválido"),
  kilometros: z.coerce.number().min(0).max(2_000_000).optional(),
  estadoEstetico: z.enum(["excelente", "bueno", "regular"]).optional(),
  valorInfoAutoManual: z.coerce.number().positive().optional(),
})

/**
 * POST /api/public/tasar
 * Tasador público de vehículos usando comparables reales de Mercado Libre Autos (MLA1744).
 */
export async function POST(request: NextRequest) {
  const blocked = checkRateLimit(request, "public-tasar", 30, 15 * 60 * 1000)
  if (blocked) return blocked

  try {
    const body = await request.json().catch(() => ({}))
    const parsed = tasarSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos", detalles: parsed.error.flatten() },
        { status: 400 },
      )
    }

    const tasacion = await tasarVehiculoMercado(parsed.data)
    return NextResponse.json({ ok: true, tasacion })
  } catch (error) {
    console.error("[POST /api/public/tasar]", error)
    return NextResponse.json(
      { error: "No se pudo consultar la tasación en este momento" },
      { status: 500 },
    )
  }
}
