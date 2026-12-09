/**
 * G-02 (CLV-11) — Datos fiscales del suscriptor de Claver.
 *
 * Se capturan en /dashboard/mi-plan ANTES de mandar a Mercado Pago y se
 * guardan en ParametroFiscal (clave `suscripcion_datos_fiscales`) del propio
 * tenant. No se pisan Empresa.cuit / Empresa.condicionIva: esos campos
 * gobiernan la facturación propia del tenant (POS/AFIP) y no se tocan acá.
 */

import { prisma } from "@/lib/prisma"
import { validarCuitAfip } from "@/lib/maestros/importador-migracion-service"

export const DATOS_FISCALES_SUSCRIPCION_CLAVE = "suscripcion_datos_fiscales"

export type CondicionIvaSuscriptor = "RI" | "MONOTRIBUTO" | "EXENTO" | "CF"

export const CONDICION_IVA_SUSCRIPTOR_LABEL: Record<CondicionIvaSuscriptor, string> = {
  RI: "Responsable Inscripto",
  MONOTRIBUTO: "Monotributista",
  EXENTO: "Exento",
  CF: "Consumidor Final",
}

export interface DatosFiscalesSuscriptor {
  /** CUIT formateado XX-XXXXXXXX-X (null solo si es Consumidor Final sin CUIT) */
  cuit: string | null
  razonSocial: string
  condicionIva: CondicionIvaSuscriptor
  confirmadoAt?: string
}

export class DatosFiscalesError extends Error {
  readonly status = 400
  readonly code = "DATOS_FISCALES_REQUERIDOS"
  constructor(
    message: string,
    readonly campos: string[],
  ) {
    super(message)
    this.name = "DatosFiscalesError"
  }
}

export function normalizarCondicionIvaSuscriptor(
  raw: unknown,
): CondicionIvaSuscriptor | null {
  if (typeof raw !== "string") return null
  const n = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_-]/g, " ")
    .trim()
  if (!n) return null
  if (n === "ri" || n.includes("responsable inscripto")) return "RI"
  if (n === "monotributo" || n.includes("monotribut")) return "MONOTRIBUTO"
  if (n === "exento" || n.includes("exento")) return "EXENTO"
  if (n === "cf" || n.includes("consumidor final")) return "CF"
  return null
}

export function formatearCuit(raw: string): string {
  const d = raw.replace(/\D/g, "")
  if (d.length !== 11) return raw
  return `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`
}

/**
 * Valida y normaliza. Lanza DatosFiscalesError (400) con los campos faltantes.
 * CUIT obligatorio salvo Consumidor Final; si viene, se valida el dígito verificador.
 */
export function validarDatosFiscalesSuscriptor(input: unknown): DatosFiscalesSuscriptor {
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const campos: string[] = []

  const razonSocial = typeof obj.razonSocial === "string" ? obj.razonSocial.trim() : ""
  if (razonSocial.length < 2) campos.push("razonSocial")

  const condicionIva = normalizarCondicionIvaSuscriptor(obj.condicionIva)
  if (!condicionIva) campos.push("condicionIva")

  const cuitRaw = typeof obj.cuit === "string" ? obj.cuit.trim() : ""
  let cuit: string | null = null
  if (cuitRaw) {
    if (!validarCuitAfip(cuitRaw)) {
      campos.push("cuit")
    } else {
      cuit = formatearCuit(cuitRaw)
    }
  } else if (condicionIva !== "CF") {
    campos.push("cuit")
  }

  if (campos.length > 0) {
    const detalle: string[] = []
    if (campos.includes("cuit")) detalle.push("CUIT válido (XX-XXXXXXXX-X)")
    if (campos.includes("razonSocial")) detalle.push("razón social")
    if (campos.includes("condicionIva")) detalle.push("condición frente al IVA")
    throw new DatosFiscalesError(
      `Para facturarte la suscripción necesitamos: ${detalle.join(", ")}.`,
      campos,
    )
  }

  return { cuit, razonSocial, condicionIva: condicionIva as CondicionIvaSuscriptor }
}

function parse(descripcion: string | null | undefined): DatosFiscalesSuscriptor | null {
  if (!descripcion) return null
  try {
    return validarDatosFiscalesSuscriptor(JSON.parse(descripcion))
  } catch {
    return null
  }
}

/** Datos fiscales confirmados por el suscriptor (o null si todavía no los cargó). */
export async function getDatosFiscalesSuscriptor(
  empresaId: number,
): Promise<DatosFiscalesSuscriptor | null> {
  const row = await prisma.parametroFiscal.findFirst({
    where: { empresaId, clave: DATOS_FISCALES_SUSCRIPCION_CLAVE, pais: "AR" },
    select: { descripcion: true, updatedAt: true },
  })
  const datos = parse(row?.descripcion)
  if (!datos) return null
  const raw = row?.descripcion ? (JSON.parse(row.descripcion) as { confirmadoAt?: string }) : {}
  return { ...datos, confirmadoAt: raw.confirmadoAt ?? row?.updatedAt?.toISOString() }
}

export async function guardarDatosFiscalesSuscriptor(
  empresaId: number,
  input: unknown,
): Promise<DatosFiscalesSuscriptor> {
  const datos = validarDatosFiscalesSuscriptor(input)
  const payload: DatosFiscalesSuscriptor = { ...datos, confirmadoAt: new Date().toISOString() }
  const descripcion = JSON.stringify(payload)
  await prisma.parametroFiscal.upsert({
    where: {
      empresaId_clave_pais: { empresaId, clave: DATOS_FISCALES_SUSCRIPCION_CLAVE, pais: "AR" },
    },
    update: { descripcion },
    create: {
      empresaId,
      clave: DATOS_FISCALES_SUSCRIPCION_CLAVE,
      valor: 1,
      descripcion,
      categoria: "comercial",
      pais: "AR",
    },
  })
  return payload
}

/**
 * Gate del checkout: si viene `input` lo valida y persiste; si no, exige que ya
 * estén confirmados. Lanza DatosFiscalesError → el route responde 400 sin llamar a MP.
 */
export async function asegurarDatosFiscalesParaCheckout(
  empresaId: number,
  input?: unknown,
): Promise<DatosFiscalesSuscriptor> {
  if (input != null) return guardarDatosFiscalesSuscriptor(empresaId, input)
  const existentes = await getDatosFiscalesSuscriptor(empresaId)
  if (!existentes) {
    throw new DatosFiscalesError(
      "Antes de pagar completá CUIT, razón social y condición frente al IVA para emitir tu factura.",
      ["cuit", "razonSocial", "condicionIva"],
    )
  }
  return existentes
}

/** Sugerencia para precargar el formulario desde los datos de la empresa. */
export async function sugerirDatosFiscalesDesdeEmpresa(empresaId: number) {
  const e = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { cuit: true, razonSocial: true, condicionIva: true },
  })
  if (!e) return null
  return {
    cuit: e.cuit && validarCuitAfip(e.cuit) ? formatearCuit(e.cuit) : "",
    razonSocial: e.razonSocial ?? "",
    condicionIva: normalizarCondicionIvaSuscriptor(e.condicionIva) ?? "",
  }
}
