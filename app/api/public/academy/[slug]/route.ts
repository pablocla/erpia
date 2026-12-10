import { type NextRequest, NextResponse } from "next/server"
import { cargarCursoPublico } from "@/lib/academy/catalogo-publico"

export const dynamic = "force-dynamic"

/** Landing pública. No incluye videoRef de lecciones con esPreview = false. */
export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params
  const result = await cargarCursoPublico(slug)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json(result.curso, {
    headers: { "Cache-Control": "public, max-age=60" },
  })
}
