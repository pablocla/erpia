import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { pdfService } from "@/lib/printer/pdf-service"
import {
  comprobanteImpresionEsDeEmpresa,
  esTipoImpresionConComprobante,
} from "@/lib/printer/comprobante-impresion-tenant"
import { z } from "zod"

const schema = z.object({
  tipo: z.enum(["factura", "nc", "nd", "remito", "presupuesto", "oc", "remito-transferencia", "remito-entrada", "pedido", "recibo", "orden-pago", "certificado-retencion-recibo", "certificado-retencion-op", "etiqueta-proceso"]),
  id: z.number().int().positive(),
})

type TipoImpresion = z.infer<typeof schema>["tipo"]

const noEncontrado = () => NextResponse.json({ error: "Comprobante no encontrado" }, { status: 404 })

/**
 * P0 tenant: el comprobante tiene que existir y ser de la empresa de la sesión.
 * etiqueta-proceso no lee la base (arma la etiqueta con los datos del body).
 */
async function puedeImprimir(tipo: TipoImpresion, id: number, empresaId: number): Promise<boolean> {
  if (!esTipoImpresionConComprobante(tipo)) return true
  return comprobanteImpresionEsDeEmpresa(tipo, id, empresaId)
}

async function generar(tipo: TipoImpresion, id: number, body?: Record<string, unknown>) {
  switch (tipo) {
    case "factura":
      return pdfService.generarFacturaPDF({ facturaId: id })
    case "nc":
      return pdfService.generarNCPDF(id)
    case "nd":
      return pdfService.generarNDPDF(id)
    case "remito":
      return pdfService.generarRemitoPDF(id)
    case "presupuesto":
      return pdfService.generarPresupuestoPDF(id)
    case "oc":
      return pdfService.generarOCPDF(id)
    case "remito-transferencia":
      return pdfService.generarRemitoTransferenciaPDF(id)
    case "remito-entrada":
      return pdfService.generarRemitoEntradaPDF(id)
    case "pedido":
      return pdfService.generarPedidoPDF(id)
    case "recibo":
      return pdfService.generarReciboPDF(id)
    case "orden-pago":
      return pdfService.generarOrdenPagoPDF(id)
    case "certificado-retencion-recibo":
      return pdfService.generarCertificadoRetencionReciboPDF(id)
    case "certificado-retencion-op":
      return pdfService.generarCertificadoRetencionOPPDF(id)
    case "etiqueta-proceso": {
      const d = ((body?.datos ?? {}) as Record<string, string | undefined>)
      return pdfService.generarEtiquetaProcesoPDF({
        procesoId: id,
        producto: d.producto ?? "Producto / Componente Genérico",
        fecha: d.fecha ?? new Date().toLocaleDateString("es-AR"),
        qrData: d.qrData,
        codigoBarras: d.codigoBarras,
      })
    }
  }
}

// ─── GET — Generar comprobante PDF/HTML por tipo+id ─────────────────────────

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const { searchParams } = new URL(request.url)
    const tipo = searchParams.get("tipo") ?? ""
    const id = parseInt(searchParams.get("id") ?? "0", 10)

    const parsed = schema.safeParse({ tipo, id })
    if (!parsed.success) {
      return NextResponse.json({ error: "Parámetros inválidos (tipo: factura|nc|nd|remito|presupuesto|oc|remito-transferencia|remito-entrada, id: número)" }, { status: 400 })
    }

    if (parsed.data.tipo === "etiqueta-proceso") {
      return NextResponse.json({ error: "Por favor, use POST para etiqueta-proceso enviando los datos requeridos" }, { status: 400 })
    }

    if (!(await puedeImprimir(parsed.data.tipo, parsed.data.id, ctx.auth.empresaId))) {
      return noEncontrado()
    }

    const result = await generar(parsed.data.tipo, parsed.data.id)

    if (!result) {
      return NextResponse.json({ error: "Tipo de comprobante no soportado" }, { status: 400 })
    }

    // Return as downloadable HTML (browser's print/save as PDF)
    return new NextResponse(result.html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `inline; filename="${result.filename}"`,
      },
    })
  } catch (error) {
    console.error("Error generando PDF:", error)
    const msg = error instanceof Error ? error.message : "Error interno"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

// ─── POST — Generar y retornar metadata + HTML en JSON ──────────────────────

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos", detalles: parsed.error.errors }, { status: 400 })
    }

    if (!(await puedeImprimir(parsed.data.tipo, parsed.data.id, ctx.auth.empresaId))) {
      return noEncontrado()
    }

    const result = await generar(parsed.data.tipo, parsed.data.id, body)

    if (!result) {
      return NextResponse.json({ error: "Tipo no soportado" }, { status: 400 })
    }

    return NextResponse.json({
      ok: true,
      html: result.html,
      filename: result.filename,
      metadata: result.metadata,
    })
  } catch (error) {
    console.error("Error generando PDF:", error)
    const msg = error instanceof Error ? error.message : "Error interno"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
