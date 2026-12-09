import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { agroService } from "@/lib/agro/agro-service"
import { agroErrorResponse, agroValidacion, leerJson } from "@/lib/agro/agro-route-utils"
import { crearSiloSchema } from "@/lib/agro/agro-schemas"

export async function GET(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  try {
    return NextResponse.json(await agroService.listarSilos(guard.auth.empresaId))
  } catch (error) {
    return agroErrorResponse(error, "agro/silos GET", request)
  }
}

export async function POST(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  const parsed = crearSiloSchema.safeParse(await leerJson(request))
  if (!parsed.success) return agroValidacion(parsed.error)
  try {
    const creado = await agroService.crearSilo(guard.auth.empresaId, parsed.data)
    return NextResponse.json(creado, { status: 201 })
  } catch (error) {
    return agroErrorResponse(error, "agro/silos POST", request)
  }
}
