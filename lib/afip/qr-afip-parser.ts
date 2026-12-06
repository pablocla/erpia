/**
 * Decodificador del QR oficial AFIP / ARCA (RG 4892).
 * Formato esperado: https://www.afip.gob.ar/fe/qr/?p=<base64_json>
 * También acepta el payload Base64 crudo o el JSON directo.
 */

export const TIPO_COMPROBANTE_LABELS: Record<number, string> = {
  1: "Factura A",
  2: "Nota de Débito A",
  3: "Nota de Crédito A",
  6: "Factura B",
  7: "Nota de Débito B",
  8: "Nota de Crédito B",
  11: "Factura C",
  12: "Nota de Débito C",
  13: "Nota de Crédito C",
  51: "Factura M",
  201: "FCE MiPyME A",
  202: "ND MiPyME A",
  203: "NC MiPyME A",
  206: "FCE MiPyME B",
  207: "ND MiPyME B",
  208: "NC MiPyME B",
  211: "FCE MiPyME C",
  212: "ND MiPyME C",
  213: "NC MiPyME C",
}

export interface AfipQrComprobante {
  version: number
  fecha: string
  cuit: string
  cuitFormateado: string
  ptoVta: number
  tipoCmp: number
  tipoCmpLabel: string
  nroCmp: number
  numeroFormateado: string
  importe: number
  moneda: string
  cotizacion: number
  tipoDocRec?: number
  nroDocRec?: string
  tipoCodAut: string
  cae: string
}

function formatCuit(cuit: string): string {
  const digits = cuit.replace(/\D/g, "")
  if (digits.length !== 11) return digits
  return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`
}

export function parseAfipQr(input: string): AfipQrComprobante {
  const raw = input.trim()
  if (!raw) {
    throw new Error("El texto del QR está vacío")
  }

  let jsonStr = ""

  if (raw.startsWith("{")) {
    jsonStr = raw
  } else {
    let encoded = raw
    if (/^https?:\/\//i.test(raw) || raw.includes("p=")) {
      try {
        const parsedUrl = new URL(raw.startsWith("http") ? raw : `https://${raw}`)
        const p = parsedUrl.searchParams.get("p")
        if (!p) throw new Error("La URL del QR no contiene el parámetro ?p=")
        encoded = p
      } catch (e) {
        if (e instanceof Error && e.message.includes("parámetro ?p=")) throw e
        const match = raw.match(/[?&]p=([^&\s]+)/i)
        if (!match) throw new Error("URL de QR ARCA/AFIP inválida")
        encoded = decodeURIComponent(match[1])
      }
    }

    // Soportar base64 estándar y base64url
    const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/")
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4)
    try {
      jsonStr = Buffer.from(padded, "base64").toString("utf8")
    } catch {
      throw new Error("No se pudo decodificar el Base64 del QR AFIP")
    }
  }

  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(jsonStr) as Record<string, unknown>
  } catch {
    throw new Error("El contenido del QR no es un JSON AFIP válido")
  }

  const cuitDigits = String(payload.cuit ?? "").replace(/\D/g, "")
  const ptoVta = Number(payload.ptoVta)
  const tipoCmp = Number(payload.tipoCmp)
  const nroCmp = Number(payload.nroCmp)
  const importe = Number(payload.importe)
  const fecha = String(payload.fecha ?? "").trim()

  if (
    cuitDigits.length !== 11 ||
    !Number.isFinite(ptoVta) ||
    !Number.isFinite(tipoCmp) ||
    !Number.isFinite(nroCmp) ||
    !Number.isFinite(importe) ||
    !fecha
  ) {
    throw new Error("El QR AFIP no tiene todos los campos obligatorios (cuit, ptoVta, tipoCmp, nroCmp, importe, fecha)")
  }

  const pvStr = String(Math.trunc(ptoVta)).padStart(4, "0")
  const nroStr = String(Math.trunc(nroCmp)).padStart(8, "0")

  return {
    version: Number(payload.ver ?? 1),
    fecha,
    cuit: cuitDigits,
    cuitFormateado: formatCuit(cuitDigits),
    ptoVta: Math.trunc(ptoVta),
    tipoCmp: Math.trunc(tipoCmp),
    tipoCmpLabel: TIPO_COMPROBANTE_LABELS[Math.trunc(tipoCmp)] ?? `Comprobante ${tipoCmp}`,
    nroCmp: Math.trunc(nroCmp),
    numeroFormateado: `${pvStr}-${nroStr}`,
    importe,
    moneda: String(payload.moneda ?? "PES"),
    cotizacion: Number(payload.ctz ?? 1) || 1,
    tipoDocRec: payload.tipoDocRec != null ? Number(payload.tipoDocRec) : undefined,
    nroDocRec: payload.nroDocRec != null ? String(payload.nroDocRec) : undefined,
    tipoCodAut: String(payload.tipoCodAut ?? "E"),
    cae: String(payload.codAut ?? ""),
  }
}
