import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { resolveAppOrigin } from "@/lib/config/public-app-url"
import { prisma } from "@/lib/prisma"
import { abrirPortalFacturacionEmpresa } from "@/lib/stripe/billing-portal"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ROLES_PORTAL = new Set(["dueno", "administrador"])

/**
 * POST /api/stripe/portal
 * Solo dueño o administrador. Sin STRIPE_SECRET_KEY → 503, también en development.
 * No devuelve una URL de mentira.
 */
export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const rol = auth.auth.rol.trim().toLowerCase()
  if (!ROLES_PORTAL.has(rol)) {
    return NextResponse.json(
      { error: "Solo el dueño o un administrador puede abrir el portal de facturación" },
      { status: 403 },
    )
  }

  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return NextResponse.json({ error: "Stripe no configurado" }, { status: 503 })
  }

  const origin = resolveAppOrigin(request.nextUrl.origin)
  const returnUrl = await resolveReturnUrl(request, origin)
  if (returnUrl instanceof NextResponse) return returnUrl

  const empresa = await prisma.empresa.findFirst({
    where: { id: auth.auth.empresaId },
    select: { id: true, email: true, nombre: true, razonSocial: true },
  })
  if (!empresa) {
    return NextResponse.json({ error: "Empresa no encontrada" }, { status: 404 })
  }

  try {
    const session = await abrirPortalFacturacionEmpresa({
      empresaId: empresa.id,
      email: empresa.email,
      nombre: empresa.razonSocial?.trim() || empresa.nombre,
      returnUrl,
    })
    return NextResponse.json({ url: session.url })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Stripe error"
    console.error("[POST /api/stripe/portal]", message)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

async function resolveReturnUrl(request: NextRequest, origin: string): Promise<string | NextResponse> {
  const canonical = `${origin}/dashboard/mi-plan`
  const body = (await request.json().catch(() => ({}))) as { return_url?: unknown }
  if (typeof body.return_url !== "string" || !body.return_url.trim()) return canonical

  let parsed: URL
  try {
    parsed = new URL(body.return_url, origin)
  } catch {
    return NextResponse.json({ error: "return_url inválida" }, { status: 400 })
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json({ error: "return_url inválida" }, { status: 400 })
  }
  if (parsed.origin !== origin || parsed.username || parsed.password) {
    return NextResponse.json({ error: "return_url externa no permitida" }, { status: 400 })
  }
  return `${parsed.origin}${parsed.pathname}${parsed.search}`
}
