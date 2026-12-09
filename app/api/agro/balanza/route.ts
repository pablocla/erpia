import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { agroService } from "@/lib/agro/agro-service"
import { agroErrorResponse, agroValidacion, leerJson, leerQuery } from "@/lib/agro/agro-route-utils"
import { crearTicketSchema, listarTicketsQuery } from "@/lib/agro/agro-schemas"

export async function GET(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  const parsed = listarTicketsQuery.safeParse(leerQuery(request))
  if (!parsed.success) return agroValidacion(parsed.error)
  try {
    return NextResponse.json(await agroService.listarTickets(guard.auth.empresaId, parsed.data))
  } catch (error) {
    return agroErrorResponse(error, "agro/balanza GET", request)
  }
}

export async function POST(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  const parsed = crearTicketSchema.safeParse(await leerJson(request))
  if (!parsed.success) return agroValidacion(parsed.error)
  try {
    const creado = await agroService.crearTicket(guard.auth.empresaId, parsed.data)
    return NextResponse.json(creado, { status: 201 })
  } catch (error) {
    return agroErrorResponse(error, "agro/balanza POST", request)
  }
}
