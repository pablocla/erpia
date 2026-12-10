import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { guardAcademy } from "@/lib/academy/guard"
import { planDirectUpload } from "@/lib/academy/video-provider"

export const dynamic = "force-dynamic"

const schema = z.object({
  provider: z.enum(["youtube", "vimeo", "loom", "mp4", "bunny", "cloudflare", "external_live"]),
})

/**
 * Dueño o administrador. Bunny/Cloudflare sin env → 503.
 * YouTube, Vimeo, Loom, MP4 y vivos responden modo costo cero, sin URL inventada.
 */
export async function POST(request: NextRequest) {
  const auth = await guardAcademy(request, true)
  if (!auth.ok) return auth.response
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Proveedor inválido" }, { status: 400 })

  const plan = planDirectUpload(parsed.data.provider)
  if (!plan.ok) return NextResponse.json({ error: plan.error }, { status: plan.status })
  if (plan.mode === "costo-cero") {
    return NextResponse.json({ mode: plan.mode, provider: plan.provider, mensaje: plan.mensaje })
  }

  const response = await fetch(plan.uploadUrl, {
    method: "POST",
    headers: plan.headers,
    body: JSON.stringify(plan.provider === "bunny" ? { title: "Claver Academy" } : { maxDurationSeconds: 7200 }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    return NextResponse.json(
      { error: "El proveedor de video rechazó el alta. No hay URL de respaldo." },
      { status: 502 },
    )
  }
  const uploadUrl =
    (typeof body.uploadURL === "string" && body.uploadURL) ||
    (typeof body.result?.uploadURL === "string" && body.result.uploadURL) ||
    null
  return NextResponse.json({
    mode: "direct",
    provider: plan.provider,
    uploadUrl,
    videoId: body.guid ?? body.uid ?? body.result?.uid ?? null,
  })
}
