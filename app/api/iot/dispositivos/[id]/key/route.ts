import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { generateDeviceKey, hashDeviceKey, readDeviceAuth, withDeviceKey } from "@/lib/iot/device-auth"

const keyBodySchema = z.object({
  salaId: z.number().int().positive().nullable().optional(),
})

/**
 * Rota la device key. La respuesta trae la clave en claro una sola vez;
 * en endpointConfig queda solo el SHA-256.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const { id: rawId } = await context.params
    const id = Number(rawId)
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Dispositivo inválido" }, { status: 400 })
    }

    let bodyRaw: unknown = {}
    try {
      const text = await request.text()
      if (text.trim()) bodyRaw = JSON.parse(text) as unknown
    } catch {
      return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
    }

    const body = keyBodySchema.safeParse(bodyRaw)
    if (!body.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 })
    }

    const dispositivo = await prisma.dispositivoIoT.findFirst({
      where: { id, ...whereEmpresa(ctx.auth.empresaId) },
      select: { id: true, endpointConfig: true },
    })
    if (!dispositivo) {
      return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 })
    }

    if (body.data.salaId != null) {
      const sala = await prisma.agroCannabisSala.findFirst({
        where: { id: body.data.salaId, ...whereEmpresa(ctx.auth.empresaId) },
        select: { id: true },
      })
      if (!sala) {
        return NextResponse.json({ error: "La sala no pertenece a la empresa" }, { status: 404 })
      }
    }

    const key = generateDeviceKey()
    const hash = hashDeviceKey(key)
    const endpointConfig =
      body.data.salaId === undefined
        ? withDeviceKey(dispositivo.endpointConfig, hash)
        : withDeviceKey(dispositivo.endpointConfig, hash, body.data.salaId)

    await prisma.dispositivoIoT.update({
      where: { id: dispositivo.id },
      data: { endpointConfig },
    })

    const guardado = readDeviceAuth(endpointConfig)
    const rotatedAt =
      typeof guardado.raw.deviceKeyRotatedAt === "string"
        ? guardado.raw.deviceKeyRotatedAt
        : new Date().toISOString()

    return NextResponse.json({ key, dispositivoId: dispositivo.id, rotatedAt })
  } catch (error) {
    console.error("Error al rotar device key IoT:", error)
    return NextResponse.json({ error: "No se pudo rotar la clave del dispositivo" }, { status: 500 })
  }
}
