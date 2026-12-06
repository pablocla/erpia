import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { parseAfipQr } from "@/lib/afip/qr-afip-parser"

/**
 * POST /api/afip/parse-qr
 * Decodifica el QR oficial de una factura electrónica AFIP/ARCA y busca si el proveedor ya existe en la empresa.
 */
export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = (await request.json().catch(() => ({}))) as { qrText?: string }
    if (!body.qrText || typeof body.qrText !== "string") {
      return NextResponse.json({ error: "qrText requerido" }, { status: 400 })
    }

    const comprobante = parseAfipQr(body.qrText)

    const proveedorExistente = await prisma.proveedor.findFirst({
      where: {
        ...whereEmpresa(auth.auth.empresaId),
        OR: [
          { cuit: comprobante.cuit },
          { cuit: comprobante.cuitFormateado },
        ],
      },
      select: { id: true, nombre: true, cuit: true },
    })

    return NextResponse.json({
      ok: true,
      comprobante,
      proveedorExistente: proveedorExistente ?? null,
    })
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "QR AFIP inválido",
      },
      { status: 400 },
    )
  }
}
