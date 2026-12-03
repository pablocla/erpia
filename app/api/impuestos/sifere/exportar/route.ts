import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import {
  cargarRegistrosSifere,
  generarArchivoPlanoSIFERE_CM03,
} from "@/lib/impuestos/sifere-export-service"

export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const periodo = typeof body?.periodo === "string" ? body.periodo : ""

    if (!/^\d{6}$/.test(periodo)) {
      return NextResponse.json({ ok: false, error: "El periodo YYYYMM es requerido" }, { status: 400 })
    }

    const empresa = await prisma.empresa.findUnique({
      where: { id: auth.auth.empresaId },
      select: { cuit: true },
    })

    if (!empresa) {
      return NextResponse.json({ ok: false, error: "Empresa no encontrada" }, { status: 404 })
    }

    const { registros, sinCodigo } = await cargarRegistrosSifere(auth.auth.empresaId, periodo)

    if (sinCodigo.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Hay jurisdicciones sin código SIFERE: ${sinCodigo.join(", ")}. No se armó el archivo para no mezclar datos.`,
        },
        { status: 422 },
      )
    }

    if (registros.length === 0) {
      return NextResponse.json(
        { ok: false, error: "No hay liquidación de IIBB de esta empresa para ese período." },
        { status: 404 },
      )
    }

    const contenidoTxt = generarArchivoPlanoSIFERE_CM03(empresa.cuit, periodo, registros)

    return new NextResponse(contenidoTxt, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="SIFERE_CM03_${empresa.cuit.replace(/\D/g, "")}_${periodo}.txt"`,
      },
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error al exportar SIFERE"
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
