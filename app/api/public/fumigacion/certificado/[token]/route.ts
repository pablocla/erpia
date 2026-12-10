import { type NextRequest, NextResponse } from "next/server"
import { leerCertificadoPublico } from "@/lib/fumigacion/certificado-publico"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/public/fumigacion/certificado/[token]
 * `/api/public/` está en RUTAS_PUBLICAS del middleware: no pide JWT.
 * El inspector prueba un token HMAC. Inválido → 404. Vencido → 410.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params
  const lectura = await leerCertificadoPublico(token)
  return NextResponse.json(lectura.body, { status: lectura.status })
}
