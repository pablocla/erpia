import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { cargarUnidadParaDocumento } from "@/lib/concesionaria/documentos-legales-data"
import { armarContratoConsignacion } from "@/lib/concesionaria/documentos-legales"
import { renderDocumentoLegalPdf } from "@/lib/concesionaria/documentos-legales-pdf"

/**
 * GET /api/concesionaria/vehiculos/[id]/pdf-consignacion
 * Contrato de consignación en PDF. 404 si la unidad no es de la empresa del usuario;
 * 409 si la unidad no está marcada como consignación. Con legajo/datos incompletos
 * igual genera el PDF y marca lo que falta.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const vehiculoId = Number((await params).id)
  if (!Number.isInteger(vehiculoId) || vehiculoId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 })
  }

  try {
    const data = await cargarUnidadParaDocumento(auth.auth.empresaId, vehiculoId)
    if (!data) {
      return NextResponse.json({ error: "Vehículo no encontrado", code: "VEHICULO_NO_ENCONTRADO" }, { status: 404 })
    }
    if (!data.vehiculo.consignacion) {
      return NextResponse.json(
        { error: "La unidad no está marcada como consignación", code: "NO_ES_CONSIGNACION" },
        { status: 409 },
      )
    }

    const model = armarContratoConsignacion({
      agencia: data.agencia,
      vehiculo: data.vehiculo,
      ficha: data.ficha,
      emitidoEn: new Date(),
    })
    const pdf = await renderDocumentoLegalPdf(model)
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="consignacion-${data.vehiculo.patente}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("[GET /api/concesionaria/vehiculos/[id]/pdf-consignacion]", error)
    return NextResponse.json({ error: "No se pudo generar el PDF" }, { status: 500 })
  }
}
