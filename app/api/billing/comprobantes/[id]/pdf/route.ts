import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { obtenerComprobanteSuscripcion } from "@/lib/billing/comprobantes-suscripcion"
import { renderComprobanteSuscripcionPdf } from "@/lib/billing/comprobante-suscripcion-pdf"

/** GET /api/billing/comprobantes/[id]/pdf — 404 si el comprobante no es de la empresa del usuario */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 })
  }

  try {
    const found = await obtenerComprobanteSuscripcion(ctx.auth.empresaId, id)
    if (!found) return NextResponse.json({ error: "No encontrado" }, { status: 404 })

    const pdf = await renderComprobanteSuscripcionPdf(found.dto, found.meta)
    const nombre = `claver-${found.dto.tipo}-${found.dto.periodo}${found.dto.estado === "emitida" ? "" : "-pendiente"}.pdf`
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${nombre}"`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (e) {
    console.error("[billing/comprobantes/pdf]", e)
    return NextResponse.json({ error: "No se pudo generar el PDF" }, { status: 500 })
  }
}
