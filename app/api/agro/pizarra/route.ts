import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { agroService } from "@/lib/agro/agro-service"
import { agroErrorResponse, agroValidacion, leerJson } from "@/lib/agro/agro-route-utils"
import { guardarPrecioSchema } from "@/lib/agro/agro-schemas"

export async function GET(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  try {
    return NextResponse.json(await agroService.pizarraActual(guard.auth.empresaId))
  } catch (error) {
    return agroErrorResponse(error, "agro/pizarra GET", request)
  }
}

export async function POST(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  const parsed = guardarPrecioSchema.safeParse(await leerJson(request))
  if (!parsed.success) return agroValidacion(parsed.error)
  try {
    const creado = await agroService.guardarPrecio(guard.auth.empresaId, parsed.data)
    return NextResponse.json(creado, { status: 201 })
  } catch (error) {
    return agroErrorResponse(error, "agro/pizarra POST", request)
  }
}
