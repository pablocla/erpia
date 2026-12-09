import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import {
  cargarTipoCambioReferencia,
  cargarUnidadParaDocumento,
  cargarVentaDeUnidad,
} from "@/lib/concesionaria/documentos-legales-data"
import { armarBoleto } from "@/lib/concesionaria/documentos-legales"
import { renderDocumentoLegalPdf } from "@/lib/concesionaria/documentos-legales-pdf"

/**
 * GET /api/concesionaria/vehiculos/[id]/pdf-boleto
 * Boleto de compraventa en PDF a partir de la venta registrada de la unidad.
 * 404 si la unidad no es de la empresa del usuario; 409 si todavía no hay venta registrada
 * (una reserva sola no genera boleto). Con legajo incompleto igual genera el PDF marcando lo que falta.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const vehiculoId = Number((await params).id)
  if (!Number.isInteger(vehiculoId) || vehiculoId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 })
  }

  try {
    const empresaId = auth.auth.empresaId
    const data = await cargarUnidadParaDocumento(empresaId, vehiculoId)
    if (!data) {
      return NextResponse.json({ error: "Vehículo no encontrado", code: "VEHICULO_NO_ENCONTRADO" }, { status: 404 })
    }
    const operacion = await cargarVentaDeUnidad(empresaId, vehiculoId)
    if (!operacion) {
      return NextResponse.json(
        { error: "La unidad no tiene una venta registrada. Registrá la venta para generar el boleto.", code: "SIN_VENTA" },
        { status: 409 },
      )
    }
    const tipoCambio = operacion.moneda === "USD" ? await cargarTipoCambioReferencia() : null

    const model = armarBoleto({
      agencia: data.agencia,
      vehiculo: data.vehiculo,
      ficha: data.ficha,
      consignacion: data.vehiculo.consignacion,
      operacion,
      tipoCambio,
      emitidoEn: new Date(),
    })
    const pdf = await renderDocumentoLegalPdf(model)
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="boleto-${data.vehiculo.patente}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("[GET /api/concesionaria/vehiculos/[id]/pdf-boleto]", error)
    return NextResponse.json({ error: "No se pudo generar el PDF" }, { status: 500 })
  }
}
