import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"
import { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { POST as postIngest } from "@/app/api/iot/ingest/route"
import { POST as postKey } from "@/app/api/iot/dispositivos/[id]/key/route"
import {
  hashDeviceKey,
  readDeviceAuth,
  resetDeviceIngestRateLimit,
  verifyDeviceKey,
  withDeviceKey,
} from "@/lib/iot/device-auth"
import { UNIDAD_POR_METRICA } from "@/lib/iot/ingest-service"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({
    ...extra,
    empresaId,
  }),
}))

const mockGetAuthContext = getAuthContext as unknown as ReturnType<typeof vi.fn>

const authOk = {
  ok: true as const,
  auth: { userId: 1, email: "a@test.com", rol: "dueno", empresaId: 7 },
}

type Device = {
  id: number
  codigo: string
  nombre: string
  empresaId: number
  activo: boolean
  endpointConfig: string | null
  umbralAlertaMin: number | null
  umbralAlertaMax: number | null
  umbralCriticoMin: number | null
  umbralCriticoMax: number | null
}

function device(overrides: Partial<Device> = {}): Device {
  return {
    id: 5,
    codigo: "SALA-1",
    nombre: "Sensor sala",
    empresaId: 7,
    activo: true,
    endpointConfig: withDeviceKey("mqtt://sala/1", hashDeviceKey("clave-ok")),
    umbralAlertaMin: null,
    umbralAlertaMax: null,
    umbralCriticoMin: null,
    umbralCriticoMax: null,
    ...overrides,
  }
}

function montar(d: Device) {
  vi.mocked(prisma.dispositivoIoT.findUnique).mockImplementation(async (args: unknown) => {
    const where = (args as { where?: { codigo?: string } })?.where
    if (where?.codigo === d.codigo) return d as never
    return null
  })
  vi.mocked(prisma.dispositivoIoT.findFirst).mockImplementation(async (args: unknown) => {
    const where = (args as { where?: { id?: number; empresaId?: number } })?.where ?? {}
    if (where.id === d.id && where.empresaId === d.empresaId) return d as never
    return null
  })
  vi.mocked(prisma.dispositivoIoT.update).mockImplementation(async (args: unknown) => {
    const data = (args as { data?: { endpointConfig?: string } })?.data
    if (typeof data?.endpointConfig === "string") d.endpointConfig = data.endpointConfig
    return d as never
  })
}

function ingestReq(key: string | null, body: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (key != null) headers["X-Device-Key"] = key
  return new NextRequest("http://test.local/api/iot/ingest", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  })
}

function keyReq(id: number) {
  return postKey(new NextRequest(`http://test.local/api/iot/dispositivos/${id}/key`, { method: "POST" }), {
    params: Promise.resolve({ id: String(id) }),
  })
}

beforeEach(() => {
  resetDeviceIngestRateLimit()
  vi.clearAllMocks()
  mockGetAuthContext.mockResolvedValue(authOk)
  vi.mocked(prisma.dispositivoIoT.findUnique).mockReset()
  vi.mocked(prisma.dispositivoIoT.findFirst).mockReset()
  vi.mocked(prisma.dispositivoIoT.update).mockReset()
  vi.mocked(prisma.lecturaIoT.findMany).mockReset()
  vi.mocked(prisma.lecturaIoT.create).mockReset()
  vi.mocked(prisma.alertaIoT.findFirst).mockReset()
  vi.mocked(prisma.alertaIoT.create).mockReset()
  vi.mocked(prisma.dispositivoIoT.findUnique).mockResolvedValue(null)
  vi.mocked(prisma.dispositivoIoT.findFirst).mockResolvedValue(null)
  vi.mocked(prisma.dispositivoIoT.update).mockResolvedValue({} as never)
  vi.mocked(prisma.lecturaIoT.findMany).mockResolvedValue([])
  vi.mocked(prisma.lecturaIoT.create).mockResolvedValue({ id: 1 } as never)
  vi.mocked(prisma.alertaIoT.findFirst).mockResolvedValue(null)
  vi.mocked(prisma.alertaIoT.create).mockResolvedValue({ id: 1 } as never)
})

describe("device auth", () => {
  it("hashea, conserva endpointConfig y verifica en tiempo constante", () => {
    expect(hashDeviceKey("abc")).toBe(hashDeviceKey("abc"))
    expect(hashDeviceKey("abc")).toMatch(/^[0-9a-f]{64}$/)
    expect(hashDeviceKey("abc")).not.toBe(hashDeviceKey("abd"))

    const plano = withDeviceKey("mqtt://broker/sala", hashDeviceKey("k"))
    expect(JSON.parse(plano)).toMatchObject({
      endpoint: "mqtt://broker/sala",
      deviceKeyHash: hashDeviceKey("k"),
    })

    const merged = JSON.parse(withDeviceKey(JSON.stringify({ host: "10.0.0.8", salaId: 4 }), "abc"))
    expect(merged.host).toBe("10.0.0.8")
    expect(merged.salaId).toBe(4)
    expect(merged.deviceKeyHash).toBe("abc")

    const roto = JSON.parse(withDeviceKey("{no-json", "abc"))
    expect(roto.endpoint).toBe("{no-json")

    expect(readDeviceAuth("mqtt://broker/sala").raw).toEqual({ endpoint: "mqtt://broker/sala" })
    expect(verifyDeviceKey("abc", hashDeviceKey("abc"))).toBe(true)
    expect(verifyDeviceKey("abd", hashDeviceKey("abc"))).toBe(false)
    expect(verifyDeviceKey("abc", null)).toBe(false)
    expect(verifyDeviceKey("", hashDeviceKey("abc"))).toBe(false)
    expect(verifyDeviceKey("abc", "aa")).toBe(false)

    expect(UNIDAD_POR_METRICA.temperatura).toBe("°C")
    expect(UNIDAD_POR_METRICA.humedad).toBe("%")
    expect(UNIDAD_POR_METRICA.humedad_sustrato).toBe("%")
    expect(UNIDAD_POR_METRICA.co2).toBe("ppm")
    expect(UNIDAD_POR_METRICA.ph).toBe("pH")
    expect(UNIDAD_POR_METRICA.ec).toBe("mS/cm")
    expect(UNIDAD_POR_METRICA.ppfd).toBe("µmol/m²/s")
    expect(UNIDAD_POR_METRICA.energia).toBe("kWh")
    expect(UNIDAD_POR_METRICA.peso).toBe("kg")
  })

  it("la ruta de ingest no referencia el guard de JWT", () => {
    const src = readFileSync(path.join(process.cwd(), "app/api/iot/ingest/route.ts"), "utf8")
    expect(src.includes("getAuthContext")).toBe(false)
    expect(src.includes("withAuthAndTenant")).toBe(false)
  })
})

describe("POST /api/iot/ingest", () => {
  it("key válida inserta lecturas y actualiza la conexión", async () => {
    montar(device())
    const res = await postIngest(ingestReq("clave-ok", { codigo: "SALA-1", temperatura: 24.5, humedad: 55 }))
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.insertadas).toBe(2)
    expect(body.alertas).toBe(0)
    expect(prisma.lecturaIoT.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ dispositivoId: 5, unidad: "°C", valor: 24.5, calidad: "ok" }),
      }),
    )
    expect(prisma.lecturaIoT.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ dispositivoId: 5, unidad: "%", valor: 55 }),
      }),
    )
    expect(prisma.dispositivoIoT.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 5 },
        data: expect.objectContaining({ ultimaConexion: expect.any(Date) }),
      }),
    )
  })

  it("key inválida responde 401 y no inserta", async () => {
    montar(device())
    const res = await postIngest(ingestReq("clave-mala", { codigo: "SALA-1", temperatura: 24 }))
    expect(res.status).toBe(401)
    expect(prisma.lecturaIoT.create).not.toHaveBeenCalled()
    expect(prisma.dispositivoIoT.update).not.toHaveBeenCalled()
  })

  it("dispositivo inactivo responde 403", async () => {
    montar(device({ activo: false }))
    const res = await postIngest(ingestReq("clave-ok", { codigo: "SALA-1", temperatura: 24 }))
    expect(res.status).toBe(403)
    expect(prisma.lecturaIoT.create).not.toHaveBeenCalled()
  })

  it("key rotada deja de valer y la nueva inserta", async () => {
    const d = device()
    montar(d)
    const rotacion = await keyReq(5)
    expect(rotacion.status).toBe(200)
    const body = await rotacion.json()
    const stored = JSON.parse(d.endpointConfig ?? "{}") as { deviceKeyHash: string; endpoint: string }
    expect(stored.endpoint).toBe("mqtt://sala/1")
    expect(stored.deviceKeyHash).toBe(hashDeviceKey(body.key))
    expect(stored.deviceKeyHash).not.toBe(body.key)
    expect(body.dispositivoId).toBe(5)
    expect(body.rotatedAt).toEqual(expect.any(String))

    const vieja = await postIngest(ingestReq("clave-ok", { codigo: "SALA-1", temperatura: 21 }))
    expect(vieja.status).toBe(401)

    const nueva = await postIngest(ingestReq(body.key, { codigo: "SALA-1", temperatura: 21 }))
    expect(nueva.status).toBe(201)
    expect(prisma.lecturaIoT.create).toHaveBeenCalledTimes(1)
  })

  it("no duplica una alerta crítica abierta", async () => {
    montar(device({ umbralCriticoMax: 30, umbralAlertaMax: 25 }))
    let abierta: { id: number } | null = null
    vi.mocked(prisma.alertaIoT.findFirst).mockImplementation(async () => abierta as never)
    vi.mocked(prisma.alertaIoT.create).mockImplementation(async () => {
      abierta = { id: 9 }
      return abierta as never
    })

    const primera = await postIngest(ingestReq("clave-ok", { codigo: "SALA-1", temperatura: 40 }))
    const segunda = await postIngest(ingestReq("clave-ok", { codigo: "SALA-1", temperatura: 41 }))
    expect(primera.status).toBe(201)
    expect(segunda.status).toBe(201)
    expect(prisma.lecturaIoT.create).toHaveBeenCalledTimes(2)
    expect(prisma.alertaIoT.create).toHaveBeenCalledTimes(1)
    expect(prisma.alertaIoT.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          dispositivoId: 5,
          tipo: "umbral",
          nivel: "critical",
          resuelta: false,
        }),
      }),
    )
  })

  it("idempotencia por timestamp al segundo no inserta dos veces", async () => {
    montar(device({ codigo: "SALA-IDEM" }))
    const guardadas: { unidad: string; valor: number; timestamp: Date }[] = []
    vi.mocked(prisma.lecturaIoT.create).mockImplementation(async (args: unknown) => {
      const data = (args as { data: { unidad: string; valor: number; timestamp: Date } }).data
      guardadas.push({ unidad: data.unidad, valor: data.valor, timestamp: data.timestamp })
      return { id: guardadas.length, ...data } as never
    })
    vi.mocked(prisma.lecturaIoT.findMany).mockImplementation(async () => guardadas as never)

    const payload = (timestamp: string) => ({
      codigo: "SALA-IDEM",
      idempotencyKey: "lote-1",
      lecturas: [{ temperatura: 24, humedad: 55, timestamp }],
    })

    const primera = await postIngest(ingestReq("clave-ok", payload("2026-06-01T15:04:05.100Z")))
    expect(primera.status).toBe(201)
    expect(prisma.lecturaIoT.create).toHaveBeenCalledTimes(2)
    expect(guardadas[0]?.timestamp.getMilliseconds()).toBe(0)

    const segunda = await postIngest(ingestReq("clave-ok", payload("2026-06-01T15:04:05.900Z")))
    expect(segunda.status).toBe(200)
    expect(await segunda.json()).toEqual({ idempotent: true })
    expect(prisma.lecturaIoT.create).toHaveBeenCalledTimes(2)
  })

  it("batch de 21 lecturas responde 400", async () => {
    montar(device())
    const res = await postIngest(
      ingestReq("clave-ok", {
        codigo: "SALA-1",
        lecturas: Array.from({ length: 21 }, () => ({ temperatura: 20 })),
      }),
    )
    expect(res.status).toBe(400)
    expect(prisma.dispositivoIoT.findUnique).not.toHaveBeenCalled()
    expect(prisma.lecturaIoT.create).not.toHaveBeenCalled()
  })

  it("supera el cupo de 30 req / 60s con 429", async () => {
    const { consumeDeviceIngestSlot } = await import("@/lib/iot/device-auth")
    for (let i = 0; i < 30; i++) consumeDeviceIngestSlot("SALA-RATE")
    const res = await postIngest(ingestReq("clave-ok", { codigo: "SALA-RATE", temperatura: 20 }))
    expect(res.status).toBe(429)
    expect(res.headers.get("Retry-After")).toBeTruthy()
    expect(prisma.dispositivoIoT.findUnique).not.toHaveBeenCalled()
  })
})

describe("dispositivo de otra empresa", () => {
  it("el hash no coincide y la rotación con otro JWT es 404", async () => {
    const ajeno = device({
      id: 9,
      codigo: "SENSOR-AJENO",
      empresaId: 99,
      endpointConfig: withDeviceKey(null, hashDeviceKey("clave-ajena")),
    })
    vi.mocked(prisma.dispositivoIoT.findUnique).mockImplementation(async (args: unknown) => {
      const where = (args as { where?: { codigo?: string } })?.where
      if (where?.codigo === ajeno.codigo) return ajeno as never
      return null
    })

    const ingest = await postIngest(ingestReq("clave-nuestra", { codigo: "SENSOR-AJENO", temperatura: 22 }))
    expect(ingest.status).toBe(401)
    expect(prisma.dispositivoIoT.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { codigo: "SENSOR-AJENO" } }),
    )
    expect(prisma.lecturaIoT.create).not.toHaveBeenCalled()

    mockGetAuthContext.mockResolvedValue({
      ok: true,
      auth: { ...authOk.auth, empresaId: 42 },
    })
    vi.mocked(prisma.dispositivoIoT.findFirst).mockImplementation(async (args: unknown) => {
      const where = (args as { where?: { id?: number; empresaId?: number } })?.where ?? {}
      if (where.id === 9 && where.empresaId === 99) return ajeno as never
      return null
    })

    const rot = await keyReq(9)
    expect(rot.status).toBe(404)
    expect(prisma.dispositivoIoT.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 9, empresaId: 42 }),
      }),
    )
    expect(prisma.dispositivoIoT.update).not.toHaveBeenCalled()
  })
})
