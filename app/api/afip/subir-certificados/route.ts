import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import {
  parsePkcs12,
  normalizePemToStorage,
  encryptPrivateKeyIfConfigured,
  readCertMeta,
  verifyCertMatchesPrivateKey,
} from "@/lib/afip/cert-utils"

/**
 * POST /api/afip/subir-certificados
 * Acepta:
 *  - form: cuit + certificadoCRT + certificadoKEY (PEM)
 *  - form: cuit + p12 (file) + password
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response

    const formData = await request.formData()
    const cuitRaw = (formData.get("cuit") as string | null)?.replace(/\D/g, "") || ""

    const empresa = await prisma.empresa.findUnique({
      where: { id: auth.auth.empresaId },
    })
    if (!empresa) {
      return NextResponse.json(
        { error: "Empresa no encontrada." },
        { status: 404 },
      )
    }

    const cuitFinal = cuitRaw || empresa.cuit?.replace(/\D/g, "") || ""
    if (!cuitFinal) {
      return NextResponse.json({ error: "CUIT requerido" }, { status: 400 })
    }

    let crtBase64: string
    let keyBase64: string
    let meta: ReturnType<typeof readCertMeta> | null = null

    const p12File = formData.get("p12") as File | null
    const password = (formData.get("password") as string | null) ?? ""

    if (p12File && typeof p12File.arrayBuffer === "function") {
      const buf = Buffer.from(await p12File.arrayBuffer())
      try {
        const parsed = parsePkcs12(buf, password)
        crtBase64 = parsed.certificadoCRT
        keyBase64 = parsed.certificadoKEY
        meta = readCertMeta(crtBase64)
      } catch (e) {
        return NextResponse.json(
          {
            error: `No se pudo leer el PKCS#12: ${e instanceof Error ? e.message : String(e)}`,
          },
          { status: 400 },
        )
      }
    } else {
      const rawCrt = formData.get("certificadoCRT")
      const rawKey = formData.get("certificadoKEY")
      const certificadoCRT =
        rawCrt instanceof File ? await rawCrt.text() : (rawCrt as string | null)
      const certificadoKEY =
        rawKey instanceof File ? await rawKey.text() : (rawKey as string | null)

      if (!certificadoCRT) {
        return NextResponse.json(
          {
            error:
              "Falta el certificado (.crt) o el archivo .p12",
          },
          { status: 400 },
        )
      }
      if (!certificadoKEY && !empresa.certificadoKEY) {
        return NextResponse.json(
          {
            error:
              "Falta la clave privada (.key). Generá primero la solicitud (.csr) en el Paso 1 o subí tu archivo .key.",
          },
          { status: 400 },
        )
      }
      crtBase64 = normalizePemToStorage(certificadoCRT)
      keyBase64 = certificadoKEY ? normalizePemToStorage(certificadoKEY) : ""
      try {
        meta = readCertMeta(crtBase64)
      } catch {
        meta = null
      }
    }

    if (meta?.estado === "VENCIDO") {
      return NextResponse.json(
        {
          error: `El certificado está vencido (vence ${meta.notAfter.toISOString().slice(0, 10)})`,
        },
        { status: 400 },
      )
    }

    const keyStored = keyBase64
      ? encryptPrivateKeyIfConfigured(keyBase64)
      : (empresa.certificadoKEY as string)

    if (!verifyCertMatchesPrivateKey(crtBase64, keyStored)) {
      return NextResponse.json(
        {
          error:
            "El certificado .crt no coincide con la clave privada guardada. Si generaste un nuevo CSR, bajá el .crt de ese mismo pedido en ARCA o subí ambos archivos (.crt y .key).",
        },
        { status: 400 },
      )
    }

    // Actualizar también el CUIT de la empresa si el usuario lo cargó en el formulario y no choca con otro tenant
    const updateData: {
      certificadoCRT: string
      certificadoKEY: string
      cuit?: string
    } = {
      certificadoCRT: crtBase64,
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
      mensaje: "Certificados guardados correctamente",
      certificado: meta
        ? {
            subjectCn: meta.subjectCn,
            notAfter: meta.notAfter.toISOString(),
            daysToExpiry: meta.daysToExpiry,
            estado: meta.estado,
            cifradoKey: keyStored.startsWith("enc:v1:"),
          }
        : undefined,
    })
  } catch (error) {
    console.error("Error al subir certificados:", error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Error al guardar certificados",
      },
      { status: 500 },
    )
  }
}
