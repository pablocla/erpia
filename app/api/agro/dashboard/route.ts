import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { agroService } from "@/lib/agro/agro-service"
import { agroErrorResponse } from "@/lib/agro/agro-route-utils"

export async function GET(request: NextRequest) {
  const guard = await getAuthContext(request)
  if (!guard.ok) return guard.response
  try {
    return NextResponse.json(await agroService.resumenDashboard(guard.auth.empresaId))
  } catch (error) {
    return agroErrorResponse(error, "agro/dashboard GET", request)
  }
}
