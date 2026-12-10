import { type NextRequest, NextResponse } from "next/server"
import { guardAcademy } from "@/lib/academy/guard"
import { resumenAcademy } from "@/lib/academy/resumen"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const auth = await guardAcademy(request, false)
  if (!auth.ok) return auth.response
  return NextResponse.json(await resumenAcademy(auth.auth.empresaId))
}
