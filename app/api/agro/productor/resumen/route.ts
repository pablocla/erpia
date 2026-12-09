import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { agroService } from "@/lib/agro/agro-service"
import { agroErrorResponse, agroValidacion, leerQuery } from "@/lib/agro/agro-route-utils"
import { productorQuery } from "@/lib/agro/agro-schemas"

export async function GET(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  const parsed = productorQuery.safeParse(leerQuery(request))
  if (!parsed.success) return agroValidacion(parsed.error)
  try {
    return NextResponse.json(await agroService.resumenProductor(guard.auth.empresaId, parsed.data.proveedorId))
  } catch (error) {
    return agroErrorResponse(error, "agro/productor/resumen GET", request)
  }
}
