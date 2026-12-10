import { prisma } from "@/lib/prisma"
import { FUMIGACION_ESTADOS_VISITA, labelPlaga, labelTipoServicio } from "@/lib/fumigacion/constants"
import {
  firmarCertificadoToken,
  urlPublicaCertificado,
  verificarCertificadoToken,
} from "@/lib/fumigacion/certificado-token"

/**
 * Claves que puede devolver la API pública. Cualquier otra (teléfono, notas,
 * precios, listado de clientes, CUIT de terceros) queda afuera.
 */
export const CERTIFICADO_PUBLICO_KEYS = [
  "numero",
  "fecha",
  "tipoServicio",
  "vigencia",
  "estado",
  "empresaNombre",
  "domicilioServicio",
] as const

export type CertificadoPublico = {
  numero: string
  fecha: string
  tipoServicio: string
  vigencia: string | null
  estado: string
  empresaNombre: string
  domicilioServicio: string
}

export type CertificadoVista = CertificadoPublico & {
  plaga: string
  sitio: string
  empresaRazonSocial: string
  empresaCuit: string
  verifyUrl: string
}

type MetaCertificado = {
  tipoServicio?: string
  plaga?: string
  sitio?: string
  direccionSitio?: string
  fechaVencimientoCertificado?: string
}

type OrdenCertificadoRow = {
  numero: string
  estado: string
  fechaCreacion: Date | string
  metadata: unknown
  empresa: { nombre: string; razonSocial: string; cuit: string } | null
  cliente: { direccion: string | null } | null
}

const ordenCertificadoSelect = {
  numero: true,
  estado: true,
  fechaCreacion: true,
  metadata: true,
  empresa: { select: { nombre: true, razonSocial: true, cuit: true } },
  cliente: { select: { direccion: true } },
} as const

function strMeta(metadata: unknown): MetaCertificado {
  if (!metadata || typeof metadata !== "object") return {}
  const row = metadata as Record<string, unknown>
  const pick = (key: keyof MetaCertificado) =>
    typeof row[key] === "string" ? (row[key] as string) : undefined
  return {
    tipoServicio: pick("tipoServicio"),
    plaga: pick("plaga"),
    sitio: pick("sitio"),
    direccionSitio: pick("direccionSitio"),
    fechaVencimientoCertificado: pick("fechaVencimientoCertificado"),
  }
}

/** Fecha de calendario AR sin correr un `YYYY-MM-DD` al día anterior. */
export function formatFechaAR(value: Date | string | null | undefined): string | null {
  if (value == null || value === "") return null
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-")
    return `${day}/${month}/${year}`
  }
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(date)
}

function labelEstado(estado: string): string {
  return FUMIGACION_ESTADOS_VISITA.find((item) => item.id === estado)?.label ?? estado
}

/**
 * La OT de fumigación es `OrdenServicio` (ordenes_servicio): tiene empresaId,
 * metadata de plaga/sitio/vigencia y el cliente del sitio.
 * `OrdenTrabajo` (prisma, mantenimiento) no guarda ese certificado.
 */
export async function buscarOrdenCertificado(
  empresaId: number,
  otId: number,
): Promise<OrdenCertificadoRow | null> {
  const row = await prisma.ordenServicio.findFirst({
    where: { id: otId, empresaId },
    select: ordenCertificadoSelect,
  })
  return row as OrdenCertificadoRow | null
}

export function aCertificadoPublico(ot: OrdenCertificadoRow): CertificadoPublico {
  const meta = strMeta(ot.metadata)
  const razon = ot.empresa?.razonSocial?.trim() || ""
  const nombre = ot.empresa?.nombre?.trim() || ""
  const domicilio = meta.direccionSitio?.trim() || ot.cliente?.direccion?.trim() || "No informado"
  return {
    numero: ot.numero,
    fecha: formatFechaAR(ot.fechaCreacion) ?? "—",
    tipoServicio: labelTipoServicio(meta.tipoServicio),
    vigencia: meta.fechaVencimientoCertificado
      ? formatFechaAR(meta.fechaVencimientoCertificado)
      : null,
    estado: labelEstado(ot.estado),
    empresaNombre: razon || nombre || "Empresa",
    domicilioServicio: domicilio,
  }
}

export type LecturaCertificadoPublico =
  | { status: 200; body: CertificadoPublico }
  | { status: 404; body: { error: string } }
  | { status: 410; body: { error: string } }

export async function leerCertificadoPublico(token: string): Promise<LecturaCertificadoPublico> {
  const ver = verificarCertificadoToken(token)
  if (!ver.ok) {
    if (ver.reason === "vencido") {
      return { status: 410, body: { error: "El enlace de verificación venció" } }
    }
    return { status: 404, body: { error: "Certificado no encontrado" } }
  }

  const ot = await buscarOrdenCertificado(ver.payload.empresaId, ver.payload.otId)
  if (!ot) return { status: 404, body: { error: "Certificado no encontrado" } }
  return { status: 200, body: aCertificadoPublico(ot) }
}

export async function armarVistaCertificado(
  empresaId: number,
  otId: number,
  origin: string,
): Promise<CertificadoVista | null> {
  const ot = await buscarOrdenCertificado(empresaId, otId)
  if (!ot) return null
  const meta = strMeta(ot.metadata)
  const token = firmarCertificadoToken({ empresaId, otId })
  return {
    ...aCertificadoPublico(ot),
    plaga: labelPlaga(meta.plaga),
    sitio: meta.sitio?.trim() || "—",
    empresaRazonSocial: ot.empresa?.razonSocial?.trim() || ot.empresa?.nombre?.trim() || "Empresa",
    empresaCuit: ot.empresa?.cuit?.trim() || "—",
    verifyUrl: urlPublicaCertificado(token, origin),
  }
}
