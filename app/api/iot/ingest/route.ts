import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { consumeDeviceIngestSlot, readDeviceAuth, verifyDeviceKey } from "@/lib/iot/device-auth"
import { parseIngestBody, persistirLecturasDispositivo } from "@/lib/iot/ingest-service"

/**
 * POST /api/iot/ingest
 * Auth: header X-Device-Key + body.codigo. Sin Bearer.
 * El cupo de 30 req/60s vive en memoria del proceso: en serverless no es global.
 */
export async function POST(request: NextRequest) {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = parseIngestBody(raw)
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status })
  }

  const slot = consumeDeviceIngestSlot(parsed.codigo)
  if (!slot.ok) {
    return NextResponse.json(
      { error: "Demasiadas lecturas para este dispositivo. Probá de nuevo en unos segundos." },
      { status: 429, headers: { "Retry-After": String(slot.retryAfterSec) } },
    )
  }

  try {
    const dispositivo = await prisma.dispositivoIoT.findUnique({
      where: { codigo: parsed.codigo },
      select: {
        id: true,
        nombre: true,
        activo: true,
        endpointConfig: true,
        umbralAlertaMin: true,
        umbralAlertaMax: true,
        umbralCriticoMin: true,
        umbralCriticoMax: true,
      },
    })

    if (!dispositivo) {
      return NextResponse.json({ error: "Credenciales de dispositivo inválidas" }, { status: 401 })
    }

    const auth = readDeviceAuth(dispositivo.endpointConfig)
    if (!verifyDeviceKey(request.headers.get("x-device-key"), auth.deviceKeyHash)) {
      return NextResponse.json({ error: "Credenciales de dispositivo inválidas" }, { status: 401 })
    }

    if (!dispositivo.activo) {
      return NextResponse.json({ error: "El dispositivo está inactivo" }, { status: 403 })
    }

    const result = await persistirLecturasDispositivo(
      {
        id: dispositivo.id,
        nombre: dispositivo.nombre,
        umbralAlertaMin: dispositivo.umbralAlertaMin,
        umbralAlertaMax: dispositivo.umbralAlertaMax,
        umbralCriticoMin: dispositivo.umbralCriticoMin,
        umbralCriticoMax: dispositivo.umbralCriticoMax,
      },
      parsed.metricas,
      { idempotente: parsed.idempotente },
    )

    if (result.idempotent) {
      return NextResponse.json({ idempotent: true })
    }

    return NextResponse.json(
      {
        ok: true,
        idempotent: false,
        dispositivoId: dispositivo.id,
        insertadas: result.insertadas,
        alertas: result.alertas,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error("Error en ingesta IoT:", error)
    return NextResponse.json({ error: "No se pudo registrar la lectura" }, { status: 500 })
  }
}
