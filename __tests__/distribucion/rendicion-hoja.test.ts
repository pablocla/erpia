import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest, NextResponse } from "next/server"
import { mockPrismaClient } from "../setup"
import { getAuthContext } from "@/lib/auth/empresa-guard"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({
    ...extra,
    empresaId,
  }),
}))

vi.mock("@/lib/monitoring/error-logger", () => ({ logError: vi.fn() }))

import { POST } from "@/app/api/distribucion/hojas-ruta/[id]/rendicion/route"
import {
  aplicarRechazo,
  calcularCierreRendicion,
  montoEsperadoDesdeParadas,
} from "@/lib/distribucion/rendicion-hoja"

const mockGetAuthContext = getAuthContext as unknown as ReturnType<typeof vi.fn>

function modelo() {
  return {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  }
}

function autenticar(empresaId = 1) {
  mockGetAuthContext.mockResolvedValue({
    ok: true,
    auth: { userId: 7, email: "ruta@empresa.test", rol: "dueno", empresaId },
  })
}

function post(id: string, body: unknown) {
  return POST(
    new NextRequest(`http://test.local/api/distribucion/hojas-ruta/${id}/rendicion`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  )
}

function hojaBase() {
  return {
    id: 5,
    empresaId: 1,
    estado: "en_ruta",
    observaciones: "Sale 6am",
    paradas: [
      {
        id: 11,
        estado: "pendiente",
        observaciones: null as string | null,
        envio: { pedidoVenta: { total: 1000 } },
      },
    ],
  }
}

function wire(initial = hojaBase()) {
  const state = { current: initial }
  mockPrismaClient.hojaRuta.findFirst.mockImplementation(async () => JSON.parse(JSON.stringify(state.current)))
  mockPrismaClient.hojaRuta.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
    state.current = { ...state.current, ...data }
    return JSON.parse(JSON.stringify(state.current))
  })
  mockPrismaClient.paradaRuta.update.mockResolvedValue({ id: 11 })
  mockPrismaClient.producto.findFirst.mockResolvedValue({ id: 9, empresaId: 1 })
  mockPrismaClient.producto.update.mockResolvedValue({ id: 9, stock: 5 })
  mockPrismaClient.movimientoStock.create.mockResolvedValue({ id: 1 })
  return state
}

beforeEach(() => {
  vi.clearAllMocks()
  mockPrismaClient.hojaRuta = modelo()
  mockPrismaClient.paradaRuta = modelo()
  mockPrismaClient.$transaction.mockImplementation(async (fn: unknown) => {
    if (typeof fn === "function") return fn(mockPrismaClient)
    return Promise.all(fn as Promise<unknown>[])
  })
  autenticar(1)
})

describe("aplicarRechazo y cierre", () => {
  it("arma una entrada de stock con las columnas que ya tiene MovimientoStock", () => {
    expect(
      aplicarRechazo({ paradaId: 3, productoId: 9, cantidad: 2, motivo: "roto", empresaId: 4 }),
    ).toEqual({
      ok: true,
      movimiento: {
        tipo: "entrada",
        cantidad: 2,
        motivo: "Reingreso por rechazo en rendición (parada 3): roto",
        productoId: 9,
        depositoId: null,
        empresaId: 4,
      },
    })
    expect(aplicarRechazo({ paradaId: 1, productoId: 1, cantidad: 0, empresaId: 1 }).ok).toBe(false)
  })

  it("calcula faltante, sobrante y el esperado desde paradas", () => {
    expect(
      calcularCierreRendicion({
        efectivoRendido: 10,
        cheques: [{ monto: 20 }],
        transferencias: [{ monto: 5 }],
        montoEsperado: 100,
      }),
    ).toMatchObject({ totalRendido: 35, diferencia: -65, tipo: "faltante" })

    expect(
      calcularCierreRendicion({
        efectivoRendido: 120,
        cheques: [],
        transferencias: [],
        montoEsperado: 100,
      }).tipo,
    ).toBe("sobrante")

    expect(
      montoEsperadoDesdeParadas([
        { envio: { pedidoVenta: { total: 10 } } },
        { envio: null },
        { envio: { pedidoVenta: { total: 2.5 } } },
      ]),
    ).toBe(12.5)
    expect(montoEsperadoDesdeParadas([{ envio: null }])).toBeNull()
  })
})

describe("POST /api/distribucion/hojas-ruta/[id]/rendicion", () => {
  it("sin token → 401", async () => {
    mockGetAuthContext.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "No autorizado" }, { status: 401 }),
    })
    const res = await post("5", { efectivoRendido: 0 })
    expect(res.status).toBe(401)
    expect(mockPrismaClient.hojaRuta.findFirst).not.toHaveBeenCalled()
  })

  it("cross-tenant: prisma devuelve null → 404", async () => {
    autenticar(9)
    mockPrismaClient.hojaRuta.findFirst.mockResolvedValue(null)
    const res = await post("5", { efectivoRendido: 0, montoEsperado: 0 })
    expect(res.status).toBe(404)
    expect(mockPrismaClient.hojaRuta.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 5, empresaId: 9 } }),
    )
    expect(mockPrismaClient.$transaction).not.toHaveBeenCalled()
  })

  it("diferencia faltante: suma efectivo, cheques y transferencias", async () => {
    wire()
    const res = await post("5", {
      efectivoRendido: 10,
      cheques: [{ numero: "100", banco: "Galicia", monto: 20 }],
      transferencias: [{ referencia: "TRX1", monto: 5 }],
      montoEsperado: 100,
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      hojaId: 5,
      estado: "finalizada",
      totalRendido: 35,
      montoEsperado: 100,
      diferencia: -65,
      tipo: "faltante",
      rechazos: [],
    })
    expect(mockPrismaClient.$transaction).toHaveBeenCalledTimes(1)
    const update = mockPrismaClient.hojaRuta.update.mock.calls[0][0]
    expect(update.data.estado).toBe("finalizada")
    expect(update.data.observaciones).toContain("Sale 6am")
    expect(update.data.observaciones).toContain("[[GB04_RENDICION]]")
  })

  it("diferencia sobrante", async () => {
    wire()
    const res = await post("5", { efectivoRendido: 120, montoEsperado: 100 })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      totalRendido: 120,
      montoEsperado: 100,
      diferencia: 20,
      tipo: "sobrante",
    })
  })

  it("$transaction que rechaza no deja estado parcial", async () => {
    wire()
    mockPrismaClient.$transaction.mockImplementation(async () => {
      throw new Error("boom")
    })
    const res = await post("5", {
      efectivoRendido: 1,
      montoEsperado: 10,
      rechazos: [{ paradaId: 11, productoId: 9, cantidad: 1, motivo: "roto" }],
    })
    expect(res.status).toBe(500)
    expect(mockPrismaClient.hojaRuta.update).not.toHaveBeenCalled()
    expect(mockPrismaClient.paradaRuta.update).not.toHaveBeenCalled()
    expect(mockPrismaClient.movimientoStock.create).not.toHaveBeenCalled()
  })

  it("si el callback tira, no se confirma el cierre de la hoja", async () => {
    wire()
    mockPrismaClient.movimientoStock.create.mockRejectedValue(new Error("stock"))
    const res = await post("5", {
      efectivoRendido: 10,
      montoEsperado: 10,
      rechazos: [{ paradaId: 11, productoId: 9, cantidad: 1 }],
    })
    expect(res.status).toBe(500)
    expect(mockPrismaClient.hojaRuta.update).not.toHaveBeenCalled()
  })

  it("segunda rendición no duplica el reingreso", async () => {
    wire()
    const body = {
      efectivoRendido: 40,
      cheques: [{ numero: "100", banco: "Galicia", monto: 30 }],
      transferencias: [{ referencia: "TRX1", monto: 10 }],
      rechazos: [{ paradaId: 11, productoId: 9, cantidad: 2, motivo: "cerrado" }],
      montoEsperado: 100,
    }
    const primera = await post("5", body)
    expect(primera.status).toBe(200)
    expect(mockPrismaClient.movimientoStock.create).toHaveBeenCalledTimes(1)
    expect(mockPrismaClient.movimientoStock.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tipo: "entrada",
        cantidad: 2,
        productoId: 9,
        empresaId: 1,
        depositoId: null,
      }),
    })
    expect(mockPrismaClient.producto.update).toHaveBeenCalledWith({
      where: { id: 9 },
      data: { stock: { increment: 2 } },
    })

    const segunda = await post("5", body)
    expect(segunda.status).toBe(200)
    expect(await segunda.json()).toEqual(await primera.json())
    expect(mockPrismaClient.movimientoStock.create).toHaveBeenCalledTimes(1)
    expect(mockPrismaClient.$transaction).toHaveBeenCalledTimes(1)
  })
})
