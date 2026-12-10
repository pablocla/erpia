import { z } from "zod"
import { prisma } from "@/lib/prisma"

export const METRIC_KEYS = [
  "temperatura",
  "humedad",
  "co2",
  "ph",
  "ec",
  "ppfd",
  "humedad_sustrato",
  "energia",
  "peso",
] as const

export type MetricKey = (typeof METRIC_KEYS)[number]

export const UNIDAD_POR_METRICA: Record<MetricKey, string> = {
  temperatura: "°C",
  humedad: "%",
  co2: "ppm",
  ph: "pH",
  ec: "mS/cm",
  ppfd: "µmol/m²/s",
  humedad_sustrato: "%",
  energia: "kWh",
  peso: "kg",
}

const ETIQUETA: Record<MetricKey, string> = {
  temperatura: "Temperatura",
  humedad: "Humedad",
  co2: "CO₂",
  ph: "pH",
  ec: "EC",
  ppfd: "PPFD",
  humedad_sustrato: "Humedad de sustrato",
  energia: "Energía",
  peso: "Peso",
}

const metricShape = {
  temperatura: z.number().finite().nullish(),
  humedad: z.number().finite().nullish(),
  co2: z.number().finite().nullish(),
  ph: z.number().finite().nullish(),
  ec: z.number().finite().nullish(),
  ppfd: z.number().finite().nullish(),
  humedad_sustrato: z.number().finite().nullish(),
  energia: z.number().finite().nullish(),
  peso: z.number().finite().nullish(),
}

const lecturaSchema = z.object({
  ...metricShape,
  timestamp: z.string().min(1).optional(),
})

const bodySchema = z.object({
  codigo: z.string().trim().min(1).max(120),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
  timestamp: z.string().min(1).optional(),
  lecturas: z.array(lecturaSchema).min(1).max(20).optional(),
  ...metricShape,
})

type LecturaInput = z.infer<typeof lecturaSchema>

export interface MetricaLectura {
  key: MetricKey
  valor: number
  unidad: string
  timestamp: Date
  clientTimestamp: boolean
}

export interface DispositivoIngest {
  id: number
  nombre: string
  umbralAlertaMin: number | null
  umbralAlertaMax: number | null
  umbralCriticoMin: number | null
  umbralCriticoMax: number | null
}

export type IngestParse =
  | { ok: true; codigo: string; metricas: MetricaLectura[]; idempotente: boolean }
  | { ok: false; status: 400; error: string }

export type PersistenciaLecturas =
  | { idempotent: true }
  | { idempotent: false; insertadas: number; alertas: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function truncarSegundo(fecha: Date): Date {
  return new Date(Math.floor(fecha.getTime() / 1000) * 1000)
}

function fail(error: string): IngestParse {
  return { ok: false, status: 400, error }
}

function metricasDe(
  source: LecturaInput,
  fallbackTs: string | undefined,
  ahora: Date,
): { ok: true; metricas: MetricaLectura[] } | { ok: false; error: string } {
  const tsRaw = source.timestamp ?? fallbackTs
  let timestamp = ahora
  let clientTimestamp = false
  if (tsRaw) {
    const parsed = new Date(tsRaw)
    if (Number.isNaN(parsed.getTime())) return { ok: false, error: "Timestamp inválido" }
    timestamp = truncarSegundo(parsed)
    clientTimestamp = true
  }

  const metricas: MetricaLectura[] = []
  for (const key of METRIC_KEYS) {
    const valor = source[key]
    if (typeof valor !== "number") continue
    metricas.push({
      key,
      valor,
      unidad: UNIDAD_POR_METRICA[key],
      timestamp,
      clientTimestamp,
    })
  }
  return { ok: true, metricas }
}

export function parseIngestBody(raw: unknown): IngestParse {
  if (isRecord(raw) && Array.isArray(raw.lecturas) && raw.lecturas.length > 20) {
    return fail("El batch admite como máximo 20 lecturas")
  }

  const parsed = bodySchema.safeParse(raw)
  if (!parsed.success) {
    if (isRecord(raw) && Array.isArray(raw.lecturas) && raw.lecturas.length === 0) {
      return fail("El batch tiene que traer entre 1 y 20 lecturas")
    }
    return fail("Datos inválidos")
  }

  const ahora = truncarSegundo(new Date())
  const data = parsed.data
  const grupos = data.lecturas ?? [data]
  const metricas: MetricaLectura[] = []

  for (const item of grupos) {
    const parte = metricasDe(item, data.timestamp, ahora)
    if (!parte.ok) return fail(parte.error)
    if (parte.metricas.length === 0) {
      return fail(
        data.lecturas
          ? "Cada lectura tiene que incluir al menos una métrica"
          : "Indicá al menos una métrica",
      )
    }
    metricas.push(...parte.metricas)
  }

  const idempotente = Boolean(data.idempotencyKey) || metricas.some((m) => m.clientTimestamp)
  return { ok: true, codigo: data.codigo, metricas, idempotente }
}

function aFecha(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value)
}

function mismoSegundo(a: Date | string, b: Date | string): boolean {
  const left = aFecha(a).getTime()
  const right = aFecha(b).getTime()
  if (Number.isNaN(left) || Number.isNaN(right)) return false
  return Math.floor(left / 1000) === Math.floor(right / 1000)
}

type FilaExistente = { unidad: string; valor: number; timestamp: Date | string }

function emparejar(
  metricas: MetricaLectura[],
  rows: FilaExistente[],
): { completas: boolean; faltantes: MetricaLectura[] } {
  const usados = new Set<number>()
  const faltantes: MetricaLectura[] = []
  for (const metrica of metricas) {
    const idx = rows.findIndex((row, index) => {
      if (usados.has(index)) return false
      return (
        row.unidad === metrica.unidad &&
        Number(row.valor) === metrica.valor &&
        mismoSegundo(row.timestamp, metrica.timestamp)
      )
    })
    if (idx < 0) faltantes.push(metrica)
    else usados.add(idx)
  }
  return { completas: faltantes.length === 0, faltantes }
}

function nivelPorUmbral(
  valor: number,
  dispositivo: DispositivoIngest,
): "critical" | "warning" | null {
  const critico =
    (dispositivo.umbralCriticoMax != null && valor > dispositivo.umbralCriticoMax) ||
    (dispositivo.umbralCriticoMin != null && valor < dispositivo.umbralCriticoMin)
  if (critico) return "critical"
  const warning =
    (dispositivo.umbralAlertaMax != null && valor > dispositivo.umbralAlertaMax) ||
    (dispositivo.umbralAlertaMin != null && valor < dispositivo.umbralAlertaMin)
  if (warning) return "warning"
  return null
}

async function escribir(
  dispositivo: DispositivoIngest,
  metricas: MetricaLectura[],
): Promise<PersistenciaLecturas> {
  const stats = { alertas: 0 }
  await prisma.$transaction(async (tx) => {
    for (const metrica of metricas) {
      const nivel = nivelPorUmbral(metrica.valor, dispositivo)
      await tx.lecturaIoT.create({
        data: {
          dispositivoId: dispositivo.id,
          valor: metrica.valor,
          unidad: metrica.unidad,
          calidad: nivel ? "alerta" : "ok",
          timestamp: metrica.timestamp,
        },
      })
      if (!nivel) continue

      const abierta = await tx.alertaIoT.findFirst({
        where: {
          dispositivoId: dispositivo.id,
          tipo: "umbral",
          nivel,
          resuelta: false,
        },
        select: { id: true },
      })
      if (abierta) continue

      await tx.alertaIoT.create({
        data: {
          dispositivoId: dispositivo.id,
          tipo: "umbral",
          nivel,
          resuelta: false,
          mensaje: `${dispositivo.nombre}: ${ETIQUETA[metrica.key]} = ${metrica.valor} ${metrica.unidad} fuera de umbral`,
          valorLeido: metrica.valor,
          umbralMin: nivel === "critical" ? dispositivo.umbralCriticoMin : dispositivo.umbralAlertaMin,
          umbralMax: nivel === "critical" ? dispositivo.umbralCriticoMax : dispositivo.umbralAlertaMax,
        },
      })
      stats.alertas += 1
    }

    await tx.dispositivoIoT.update({
      where: { id: dispositivo.id },
      data: { ultimaConexion: new Date() },
    })
  })

  return { idempotent: false, insertadas: metricas.length, alertas: stats.alertas }
}

export async function persistirLecturasDispositivo(
  dispositivo: DispositivoIngest,
  metricas: MetricaLectura[],
  opts: { idempotente: boolean },
): Promise<PersistenciaLecturas> {
  if (opts.idempotente) {
    const existentes = await prisma.lecturaIoT.findMany({
      where: {
        dispositivoId: dispositivo.id,
        OR: metricas.map((metrica) => ({
          unidad: metrica.unidad,
          valor: metrica.valor,
          timestamp: {
            gte: metrica.timestamp,
            lt: new Date(metrica.timestamp.getTime() + 1000),
          },
        })),
      },
      select: { unidad: true, valor: true, timestamp: true },
    })
    const { completas, faltantes } = emparejar(metricas, existentes)
    if (completas) {
      await prisma.dispositivoIoT.update({
        where: { id: dispositivo.id },
        data: { ultimaConexion: new Date() },
      })
      return { idempotent: true }
    }
    return escribir(dispositivo, faltantes)
  }

  return escribir(dispositivo, metricas)
}
