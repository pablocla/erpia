import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { resolveAppOrigin } from "@/lib/config/public-app-url"
import { armarVistaCertificado } from "@/lib/fumigacion/certificado-publico"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Vista autenticada del certificado. Otra empresa → 404 (findFirst por empresaId). */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ otId: string }> },
) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const otId = Number((await context.params).otId)
  if (!Number.isInteger(otId) || otId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 })
  }

  try {
    const vista = await armarVistaCertificado(
      auth.auth.empresaId,
      otId,
      resolveAppOrigin(request.nextUrl.origin),
    )
    if (!vista) return NextResponse.json({ error: "No encontrada" }, { status: 404 })
    return NextResponse.json(vista)
  } catch (error) {
    console.error("[GET /api/fumigacion/certificado/vista]", error)
    return NextResponse.json({ error: "No se pudo armar el certificado" }, { status: 500 })
  }
}
