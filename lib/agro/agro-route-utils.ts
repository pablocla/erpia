import { NextResponse, type NextRequest } from "next/server"
import type { z } from "zod"
import { AgroError } from "@/lib/agro/agro-service"
import { logError } from "@/lib/monitoring/error-logger"

/** Respuesta 400 homogénea para payloads/queries inválidos. */
export function agroValidacion(error: z.ZodError) {
  return NextResponse.json({ error: "Payload inválido", detalles: error.flatten() }, { status: 400 })
}

/** Lee el body JSON; null si no es JSON válido (→ 400 por zod). */
export async function leerJson(request: NextRequest): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

/** Query string → objeto plano (para zod .strict()). */
export function leerQuery(request: NextRequest): Record<string, string> {
  return Object.fromEntries(request.nextUrl.searchParams.entries())
}

/** AgroError → 400/404/409; resto → 500 sin filtrar detalles internos. */
export function agroErrorResponse(error: unknown, contexto: string, request?: NextRequest) {
  if (error instanceof AgroError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  const code = (error as { code?: string } | null)?.code
  if (code === "P2002") {
    return NextResponse.json({ error: "Número o código duplicado, reintentá" }, { status: 409 })
  }
  logError(contexto, error, request)
  return NextResponse.json({ error: "Error interno del servidor." }, { status: 500 })
}
