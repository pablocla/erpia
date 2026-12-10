import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { evaluarAmbienteSala, LECTURA_DEMO, type EtapaCultivo } from "@/lib/iot/vpd-cannabis"
import {
  persistirLecturasDispositivo,
  UNIDAD_POR_METRICA,
  type MetricaLectura,
  type MetricKey,
} from "@/lib/iot/ingest-service"

const simularSchema = z.object({
  etapa: z.enum(["esqueje", "vegetativo", "floracion", "secado"]).optional().default("floracion"),
  tempC: z.number().finite().optional(),
  humedadPct: z.number().finite().min(0).max(100).optional(),
  co2Ppm: z.number().finite().nonnegative().optional(),
  ph: z.number().finite().optional(),
  ec: z.number().finite().nonnegative().optional(),
  dispositivoId: z.number().int().positive().optional(),
})

function pushMetrica(destino: MetricaLectura[], key: MetricKey, valor: number | undefined, ahora: Date) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return
  destino.push({
    key,
    valor,
    unidad: UNIDAD_POR_METRICA[key],
    timestamp: ahora,
    clientTimestamp: false,
  })
}

/** Demo comercial autenticada. No abre la ingesta de sensores al browser. */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    let raw: unknown = {}
    try {
      const text = await request.text()
      if (text.trim()) raw = JSON.parse(text) as unknown
    } catch {
      return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
    }

    const parsed = simularSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos", detalles: parsed.error.flatten() }, { status: 400 })
    }

    const etapa = parsed.data.etapa as EtapaCultivo
    const base = LECTURA_DEMO[etapa]
    const tempC = parsed.data.tempC ?? base.tempC
    const humedadPct = parsed.data.humedadPct ?? base.humedadPct
    const co2Ppm = etapa === "secado" ? undefined : (parsed.data.co2Ppm ?? base.co2Ppm)
    const ph = etapa === "secado" ? undefined : (parsed.data.ph ?? base.ph)
    const ec = etapa === "secado" ? undefined : (parsed.data.ec ?? base.ec)

    const evaluacion = evaluarAmbienteSala(etapa, { tempC, humedadPct, co2Ppm, ph, ec })

    const dispositivo = parsed.data.dispositivoId
      ? await prisma.dispositivoIoT.findFirst({
          where: { id: parsed.data.dispositivoId, ...whereEmpresa(ctx.auth.empresaId) },
        })
      : await prisma.dispositivoIoT.findFirst({
          where: { ...whereEmpresa(ctx.auth.empresaId), activo: true },
          orderBy: { id: "asc" },
        })

    if (parsed.data.dispositivoId && !dispositivo) {
      return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 })
    }
    if (dispositivo && !dispositivo.activo) {
      return NextResponse.json({ error: "El dispositivo está inactivo" }, { status: 403 })
    }

    let persistido = false
    if (dispositivo) {
      const ahora = new Date()
      const metricas: MetricaLectura[] = []
      pushMetrica(metricas, "temperatura", tempC, ahora)
      pushMetrica(metricas, "humedad", humedadPct, ahora)
      pushMetrica(metricas, "co2", co2Ppm, ahora)
      pushMetrica(metricas, "ph", ph, ahora)
      pushMetrica(metricas, "ec", ec, ahora)
      await persistirLecturasDispositivo(
        {
          id: dispositivo.id,
          nombre: dispositivo.nombre,
          umbralAlertaMin: dispositivo.umbralAlertaMin,
          umbralAlertaMax: dispositivo.umbralAlertaMax,
          umbralCriticoMin: dispositivo.umbralCriticoMin,
          umbralCriticoMax: dispositivo.umbralCriticoMax,
        },
        metricas,
        { idempotente: false },
      )
      persistido = true
    }

    return NextResponse.json({
      ...evaluacion,
      etapa,
      tempC,
      humedadPct,
      co2Ppm: co2Ppm ?? null,
      ph: ph ?? null,
      ec: ec ?? null,
      persistido,
      dispositivoId: dispositivo?.id ?? null,
      dispositivoNombre: dispositivo?.nombre ?? null,
    })
  } catch (error) {
    console.error("Error al simular lectura IoT:", error)
    return NextResponse.json({ error: "No se pudo simular la lectura" }, { status: 500 })
  }
}
