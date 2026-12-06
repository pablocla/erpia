import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import {
  encryptPrivateKeyIfConfigured,
  generateAfipCsrAndKey,
} from "@/lib/afip/cert-utils"

/**
 * POST /api/afip/generar-csr
 * Genera par RSA-2048 + CSR X.509 para que el comercio lo suba a ARCA sin usar OpenSSL.
 * Guarda la clave privada cifrada en Empresa.certificadoKEY y devuelve el archivo .csr listo para descargar.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response

    const body = (await request.json().catch(() => ({}))) as {
      cuit?: string
      razonSocial?: string
      alias?: string
    }

    const empresa = await prisma.empresa.findUnique({
      where: { id: auth.auth.empresaId },
      select: { id: true, nombre: true, razonSocial: true, cuit: true },
    })

    if (!empresa) {
      return NextResponse.json({ error: "Empresa no encontrada" }, { status: 404 })
    }

    const cuitRaw = body.cuit?.replace(/\D/g, "") || ""
    const cuitFinal = cuitRaw || empresa.cuit?.replace(/\D/g, "") || ""
    if (cuitFinal.length !== 11) {
      return NextResponse.json(
        { error: "Ingresá un CUIT válido de 11 dígitos antes de generar la solicitud." },
        { status: 400 },
      )
    }

    const razonFinal =
      body.razonSocial?.trim() || empresa.razonSocial?.trim() || empresa.nombre || "Empresa"

    const { csrPem, keyBase64, cuitClean, alias } = generateAfipCsrAndKey({
      cuit: cuitFinal,
      razonSocial: razonFinal,
      alias: body.alias,
    })

    const keyStored = encryptPrivateKeyIfConfigured(keyBase64)

    const updateData: { certificadoKEY: string; cuit?: string } = {
      certificadoKEY: keyStored,
    }

    if (cuitRaw && cuitRaw !== empresa.cuit?.replace(/\D/g, "")) {
      const conflicto = await prisma.empresa.findFirst({
        where: { cuit: cuitRaw, id: { not: empresa.id } },
        select: { id: true },
      })
      if (!conflicto) {
        updateData.cuit = cuitRaw
      }
    }

    await prisma.empresa.update({
      where: { id: empresa.id },
      data: updateData,
    })

    return NextResponse.json({
      success: true,
      csrPem,
      filename: `claver-arca-${cuitClean}.csr`,
      cuit: cuitClean,
      alias,
    })
  } catch (error) {
    console.error("Error al generar CSR ARCA:", error)
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo generar la solicitud CSR",
      },
      { status: 500 },
    )
  }
}
