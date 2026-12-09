import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { agroService } from "@/lib/agro/agro-service"
import { agroErrorResponse, agroValidacion, leerJson, leerQuery } from "@/lib/agro/agro-route-utils"
import { crearContratoSchema, listarContratosQuery } from "@/lib/agro/agro-schemas"

export async function GET(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  const parsed = listarContratosQuery.safeParse(leerQuery(request))
  if (!parsed.success) return agroValidacion(parsed.error)
  try {
    return NextResponse.json(await agroService.listarContratos(guard.auth.empresaId, parsed.data))
  } catch (error) {
    return agroErrorResponse(error, "agro/contratos GET", request)
  }
}

export async function POST(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  const parsed = crearContratoSchema.safeParse(await leerJson(request))
  if (!parsed.success) return agroValidacion(parsed.error)
  try {
    const creado = await agroService.crearContrato(guard.auth.empresaId, parsed.data)
    return NextResponse.json(creado, { status: 201 })
  } catch (error) {
    return agroErrorResponse(error, "agro/contratos POST", request)
  }
}
