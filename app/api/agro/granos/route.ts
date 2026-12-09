import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { agroService } from "@/lib/agro/agro-service"
import { agroErrorResponse, agroValidacion, leerJson } from "@/lib/agro/agro-route-utils"
import { crearGranoSchema } from "@/lib/agro/agro-schemas"

export async function GET(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  try {
    return NextResponse.json(await agroService.listarGranos(guard.auth.empresaId))
  } catch (error) {
    return agroErrorResponse(error, "agro/granos GET", request)
  }
}

export async function POST(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  const parsed = crearGranoSchema.safeParse(await leerJson(request))
  if (!parsed.success) return agroValidacion(parsed.error)
  try {
    const creado = await agroService.crearGrano(guard.auth.empresaId, parsed.data)
    return NextResponse.json(creado, { status: 201 })
  } catch (error) {
    return agroErrorResponse(error, "agro/granos POST", request)
  }
}
