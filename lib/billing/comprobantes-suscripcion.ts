/**
 * G-02 (CLV-11) — Factura A/B automática de Claver al suscriptor.
 *
 * Persistencia (sin cambios de schema): cada comprobante es una fila de
 * ParametroFiscal del tenant SUSCRIPTOR con
 *   clave     = `suscripcion_cbte:<YYYY-MM>`  (período en hora AR)
 *   categoria = "suscripcion_cbte"
 *   valor     = total con IVA
 *   descripcion = JSON (ComprobanteSuscripcionMeta)
 * El @@unique([empresaId, clave, pais]) es el candado de idempotencia: un webhook
 * repetido no puede crear un segundo comprobante para el mismo período.
 *
 * Emisión: si CLAVER_EMISOR_CUIT apunta a la empresa de Claver (con certificados
 * AFIP cargados) se crea la Factura en ESE tenant y se pide CAE con el servicio
 * existente (solicitarCaeFactura). Si no está configurada o AFIP falla, el
 * comprobante queda "pendiente" (encolado) y el cobro sigue su curso.
 */

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { whereEmpresa } from "@/lib/auth/empresa-guard"
import { solicitarCaeFactura } from "@/lib/afip/solicitar-cae-factura"
import {
  CONDICION_IVA_SUSCRIPTOR_LABEL,
  formatearCuit,
  getDatosFiscalesSuscriptor,
  type CondicionIvaSuscriptor,
  type DatosFiscalesSuscriptor,
} from "@/lib/billing/datos-fiscales-suscriptor"

export const COMPROBANTE_SUSCRIPCION_CATEGORIA = "suscripcion_cbte"
export const COMPROBANTE_SUSCRIPCION_PREFIJO = "suscripcion_cbte:"
const IVA_PCT = 21

export type TipoFacturaSuscripcion = "A" | "B"
export type EstadoComprobanteSuscripcion = "pendiente" | "emitida"

export interface ComprobanteSuscripcionMeta {
  version: 1
  periodo: string
  tipo: TipoFacturaSuscripcion
  tipoCbte: 1 | 6
  estado: EstadoComprobanteSuscripcion
  /** emisor_no_configurado | emisor_sin_certificado | afip_error | datos_fiscales_faltantes */
  motivoPendiente?: string
  ultimoError?: string
  intentos: number
  neto: number
  iva: number
  total: number
  skus: string[]
  receptor: {
    cuit: string | null
    razonSocial: string
    condicionIva: CondicionIvaSuscriptor
  }
  emisor?: { cuit: string; razonSocial: string; puntoVenta: number; empresaId: number }
  facturaId?: number
  numero?: number
  puntoVenta?: number
  cae?: string
  vencimientoCAE?: string
  creadoAt: string
  emitidoAt?: string
}

export interface ComprobanteSuscripcionDTO {
  id: number
  periodo: string
  tipo: TipoFacturaSuscripcion
  estado: EstadoComprobanteSuscripcion
  numero: string | null
  neto: number
  iva: number
  total: number
  cae: string | null
  vencimientoCAE: string | null
  fecha: string
  motivoPendiente: string | null
}

export interface EmisorClaverConfig {
  cuit: string
  puntoVenta: number | null
}

/** Factura A solo para Responsable Inscripto; B para Monotributo, Exento y CF. */
export function tipoFacturaParaCondicion(condicion: CondicionIvaSuscriptor): TipoFacturaSuscripcion {
  return condicion === "RI" ? "A" : "B"
}

/**
 * Env vars de la cuenta emisora de Claver:
 *   CLAVER_EMISOR_CUIT         CUIT de la Empresa (tenant) de Claver que tiene certificados AFIP
 *   CLAVER_EMISOR_PUNTO_VENTA  (opcional) punto de venta WSFE; default Empresa.puntoVenta
 */
export function getEmisorClaverConfig(): EmisorClaverConfig | null {
  const cuit = (process.env.CLAVER_EMISOR_CUIT ?? "").replace(/\D/g, "")
  if (cuit.length !== 11) return null
  const pv = Number(process.env.CLAVER_EMISOR_PUNTO_VENTA)
  return { cuit, puntoVenta: Number.isInteger(pv) && pv > 0 ? pv : null }
}

/** Período YYYY-MM en hora de Argentina. */
export function periodoSuscripcion(fecha: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(fecha)
  const y = parts.find((p) => p.type === "year")?.value
  const m = parts.find((p) => p.type === "month")?.value
  return `${y}-${m}`
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}

function parseMeta(descripcion: string | null | undefined): ComprobanteSuscripcionMeta | null {
  if (!descripcion) return null
  try {
    const m = JSON.parse(descripcion) as ComprobanteSuscripcionMeta
    return m && m.version === 1 ? m : null
  } catch {
    return null
  }
}

function esUniqueViolation(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: string }).code === "P2002")
}

function rangoPeriodo(periodo: string): { desde: Date; hasta: Date } {
  const [y, m] = periodo.split("-").map(Number)
  return { desde: new Date(y, m - 1, 1), hasta: new Date(y, m, 0) }
}

async function guardarMeta(id: number, meta: ComprobanteSuscripcionMeta) {
  await prisma.parametroFiscal.update({
    where: { id },
    data: { descripcion: JSON.stringify(meta), valor: meta.total },
  })
}

/**
 * Intenta emitir con la cuenta de Claver. Nunca lanza: devuelve la meta actualizada.
 */
async function intentarEmitir(
  empresaSuscriptoraId: number,
  meta: ComprobanteSuscripcionMeta,
): Promise<ComprobanteSuscripcionMeta> {
  const next: ComprobanteSuscripcionMeta = { ...meta, intentos: meta.intentos + 1 }
  const cfg = getEmisorClaverConfig()
  if (!cfg) {
    return { ...next, estado: "pendiente", motivoPendiente: "emisor_no_configurado" }
  }

  try {
    const emisor = await prisma.empresa.findFirst({
      where: { cuit: { in: [cfg.cuit, formatearCuit(cfg.cuit)] } },
      select: {
        id: true,
        cuit: true,
        razonSocial: true,
        puntoVenta: true,
        certificadoCRT: true,
        certificadoKEY: true,
      },
    })
    if (!emisor) {
      return { ...next, estado: "pendiente", motivoPendiente: "emisor_no_configurado" }
    }
    const puntoVenta = cfg.puntoVenta ?? emisor.puntoVenta ?? 1
    next.emisor = {
      cuit: formatearCuit(emisor.cuit),
      razonSocial: emisor.razonSocial,
      puntoVenta,
      empresaId: emisor.id,
    }
    if (!emisor.certificadoCRT || !emisor.certificadoKEY) {
      return { ...next, estado: "pendiente", motivoPendiente: "emisor_sin_certificado" }
    }

    const marker = `SUSCRIPCION_CLAVER empresa=${empresaSuscriptoraId} periodo=${meta.periodo}`
    let facturaId = meta.facturaId
    if (!facturaId) {
      const previa = await prisma.factura.findFirst({
        where: { empresaId: emisor.id, observaciones: marker },
        select: { id: true },
      })
      facturaId = previa?.id
    }

    if (!facturaId) {
      const condLabel = CONDICION_IVA_SUSCRIPTOR_LABEL[meta.receptor.condicionIva]
      let cliente = meta.receptor.cuit
        ? await prisma.cliente.findFirst({
            where: {
              empresaId: emisor.id,
              cuit: { in: [meta.receptor.cuit, meta.receptor.cuit.replace(/\D/g, "")] },
            },
            select: { id: true },
          })
        : null
      if (!cliente) {
        cliente = await prisma.cliente.create({
          data: {
            empresaId: emisor.id,
            nombre: meta.receptor.razonSocial,
            cuit: meta.receptor.cuit,
            condicionIva: condLabel,
            observaciones: `Suscriptor Claver (empresa ${empresaSuscriptoraId})`,
          },
          select: { id: true },
        })
      }

      const ultima = await prisma.factura.findFirst({
        where: { empresaId: emisor.id, tipo: meta.tipo, puntoVenta },
        orderBy: { numero: "desc" },
        select: { numero: true },
      })
      const numero = (ultima?.numero ?? 0) + 1
      const { desde, hasta } = rangoPeriodo(meta.periodo)
      const factura = await prisma.factura.create({
        data: {
          empresaId: emisor.id,
          clienteId: cliente.id,
          tipo: meta.tipo,
          tipoCbte: meta.tipoCbte,
          numero,
          puntoVenta,
          subtotal: meta.neto,
          iva: meta.iva,
          total: meta.total,
          estado: "pendiente",
          concepto: 2,
          fechaServicioDesde: desde,
          fechaServicioHasta: hasta,
          fechaVtoPago: new Date(),
          condicionIvaReceptor: condLabel,
          observaciones: marker,
          lineas: {
            create: [
              {
                descripcion: `Suscripción Claver ${meta.periodo} (${meta.skus.join(", ")})`,
                cantidad: 1,
                precioUnitario: meta.neto,
                porcentajeIva: IVA_PCT,
                subtotal: meta.neto,
                iva: meta.iva,
                total: meta.total,
              },
            ],
          },
        },
        select: { id: true, numero: true },
      })
      facturaId = factura.id
      next.numero = factura.numero
    }
    next.facturaId = facturaId
    next.puntoVenta = puntoVenta

    const res = await solicitarCaeFactura(facturaId)
    if (res.ok && res.cae) {
      const f = await prisma.factura.findFirst({
        where: { id: facturaId, empresaId: emisor.id },
        select: { numero: true },
      })
      return {
        ...next,
        numero: f?.numero ?? next.numero,
        estado: "emitida",
        motivoPendiente: undefined,
        ultimoError: undefined,
        cae: res.cae,
        vencimientoCAE: res.vencimientoCAE,
        emitidoAt: new Date().toISOString(),
      }
    }
    return {
      ...next,
      estado: "pendiente",
      motivoPendiente: "afip_error",
      ultimoError: res.error ?? "AFIP sin CAE",
    }
  } catch (err) {
    return {
      ...next,
      estado: "pendiente",
      motivoPendiente: "afip_error",
      ultimoError: err instanceof Error ? err.message : String(err),
    }
  }
}

export interface RegistrarComprobanteResult {
  id: number | null
  estado: EstadoComprobanteSuscripcion | "sin_datos_fiscales"
  tipo?: TipoFacturaSuscripcion
  duplicado: boolean
}

/**
 * Llamado desde onSuscripcionPagada (MP authorized). Idempotente por (empresa, período).
 * Nunca lanza hacia el webhook: los errores quedan en la meta como pendiente.
 */
export async function registrarComprobanteSuscripcion(params: {
  empresaId: number
  skus: string[]
  montoNeto: number
  fecha?: Date
}): Promise<RegistrarComprobanteResult> {
  const periodo = periodoSuscripcion(params.fecha)
  const clave = `${COMPROBANTE_SUSCRIPCION_PREFIJO}${periodo}`

  const existente = await prisma.parametroFiscal.findFirst({
    where: { empresaId: params.empresaId, clave, pais: "AR" },
  })
  if (existente) {
    return reintentarSiPendiente(params.empresaId, existente.id, existente.descripcion, true)
  }

  const datos: DatosFiscalesSuscriptor | null = await getDatosFiscalesSuscriptor(params.empresaId)
  const receptor = datos ?? {
    cuit: null,
    razonSocial: "",
    condicionIva: "CF" as CondicionIvaSuscriptor,
  }
  const neto = round2(params.montoNeto)
  const iva = round2((neto * IVA_PCT) / 100)
  const tipo = tipoFacturaParaCondicion(receptor.condicionIva)
  const meta: ComprobanteSuscripcionMeta = {
    version: 1,
    periodo,
    tipo,
    tipoCbte: tipo === "A" ? 1 : 6,
    estado: "pendiente",
    motivoPendiente: datos ? undefined : "datos_fiscales_faltantes",
    intentos: 0,
    neto,
    iva,
    total: round2(neto + iva),
    skus: params.skus,
    receptor: {
      cuit: receptor.cuit,
      razonSocial: receptor.razonSocial,
      condicionIva: receptor.condicionIva,
    },
    creadoAt: new Date().toISOString(),
  }

  let row: { id: number }
  try {
    row = await prisma.parametroFiscal.create({
      data: {
        empresaId: params.empresaId,
        clave,
        pais: "AR",
        categoria: COMPROBANTE_SUSCRIPCION_CATEGORIA,
        valor: meta.total,
        descripcion: JSON.stringify(meta),
        normativa: "RG 4291 (WSFE)",
      },
      select: { id: true },
    })
  } catch (err) {
    if (esUniqueViolation(err)) {
      const ganador = await prisma.parametroFiscal.findFirst({
        where: { empresaId: params.empresaId, clave, pais: "AR" },
      })
      return { id: ganador?.id ?? null, estado: "pendiente", tipo, duplicado: true }
    }
    throw err
  }

  // Sin datos fiscales confirmados no emitimos (no inventamos receptor): queda encolado.
  if (!datos) {
    return { id: row.id, estado: "sin_datos_fiscales", tipo, duplicado: false }
  }

  const final = await intentarEmitir(params.empresaId, meta)
  await guardarMeta(row.id, final)
  return { id: row.id, estado: final.estado, tipo: final.tipo, duplicado: false }
}

async function reintentarSiPendiente(
  empresaId: number,
  id: number,
  descripcion: string | null,
  duplicado: boolean,
): Promise<RegistrarComprobanteResult> {
  let meta = parseMeta(descripcion)
  if (!meta) return { id, estado: "pendiente", duplicado }
  if (meta.estado === "emitida") {
    return { id, estado: meta.estado, tipo: meta.tipo, duplicado }
  }
  if (meta.motivoPendiente === "datos_fiscales_faltantes") {
    const datos = await getDatosFiscalesSuscriptor(empresaId)
    if (!datos) return { id, estado: "sin_datos_fiscales", tipo: meta.tipo, duplicado }
    const tipo = tipoFacturaParaCondicion(datos.condicionIva)
    meta = {
      ...meta,
      tipo,
      tipoCbte: tipo === "A" ? 1 : 6,
      motivoPendiente: undefined,
      receptor: { cuit: datos.cuit, razonSocial: datos.razonSocial, condicionIva: datos.condicionIva },
    }
  }
  const final = await intentarEmitir(empresaId, meta)
  await guardarMeta(id, final)
  return { id, estado: final.estado, tipo: final.tipo, duplicado }
}

/** Reintento manual/cron de un comprobante encolado (reusa la misma Factura si ya existe). */
export async function reintentarComprobanteSuscripcion(empresaId: number, id: number) {
  const row = await prisma.parametroFiscal.findFirst({
    where: whereEmpresa(empresaId, {
      id,
      categoria: COMPROBANTE_SUSCRIPCION_CATEGORIA,
    }) as Prisma.ParametroFiscalWhereInput,
  })
  if (!row) return null
  return reintentarSiPendiente(empresaId, row.id, row.descripcion, false)
}

function toDTO(row: {
  id: number
  descripcion: string | null
  createdAt: Date
}): ComprobanteSuscripcionDTO | null {
  const m = parseMeta(row.descripcion)
  if (!m) return null
  const numero =
    m.numero && m.puntoVenta
      ? `${String(m.puntoVenta).padStart(5, "0")}-${String(m.numero).padStart(8, "0")}`
      : null
  return {
    id: row.id,
    periodo: m.periodo,
    tipo: m.tipo,
    estado: m.estado,
    numero,
    neto: m.neto,
    iva: m.iva,
    total: m.total,
    cae: m.cae ?? null,
    vencimientoCAE: m.vencimientoCAE ?? null,
    fecha: (m.emitidoAt ?? row.createdAt.toISOString()),
    motivoPendiente: m.motivoPendiente ?? null,
  }
}

/** Listado limitado a la empresa autenticada. */
export async function listarComprobantesSuscripcion(
  empresaId: number,
): Promise<ComprobanteSuscripcionDTO[]> {
  const rows = await prisma.parametroFiscal.findMany({
    where: whereEmpresa(empresaId, {
      categoria: COMPROBANTE_SUSCRIPCION_CATEGORIA,
      pais: "AR",
    }) as Prisma.ParametroFiscalWhereInput,
    orderBy: { createdAt: "desc" },
    select: { id: true, descripcion: true, createdAt: true },
    take: 60,
  })
  return rows.map(toDTO).filter((x): x is ComprobanteSuscripcionDTO => x !== null)
}

/** Un comprobante de la empresa autenticada; null si no existe o es de otra empresa. */
export async function obtenerComprobanteSuscripcion(empresaId: number, id: number) {
  if (!Number.isInteger(id) || id <= 0) return null
  const row = await prisma.parametroFiscal.findFirst({
    where: whereEmpresa(empresaId, {
      id,
      categoria: COMPROBANTE_SUSCRIPCION_CATEGORIA,
    }) as Prisma.ParametroFiscalWhereInput,
    select: { id: true, descripcion: true, createdAt: true },
  })
  if (!row) return null
  const meta = parseMeta(row.descripcion)
  const dto = toDTO(row)
  if (!meta || !dto) return null
  return { dto, meta }
}
