/**
 * P0: POST /api/hospitalidad/reservas valida habitación, cliente y cerradura contra la empresa
 * de la sesión. Cross-tenant → 404, sin crear la reserva y sin generar/devolver PIN.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

const { generarLlaveTemporal } = vi.hoisted(() => ({ generarLlaveTemporal: vi.fn() }))
vi.mock("@/lib/iot/cerraduras-service", () => ({
  CerraduraIoTService: class {
    generarLlaveTemporal = generarLlaveTemporal
  },
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { POST, GET } from "@/app/api/hospitalidad/reservas/route"

const model = () => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
})
// Modelos de hotel no están en el mock global de __tests__/setup.ts
const m = mockPrismaClient as any
m.habitacion = model()
m.reservaHotel = model()
m.cerraduraIoT = model()

const body = {
  clienteId: 11,
  habitacionId: 21,
  checkIn: "2026-12-10T14:00:00.000Z",
  checkOut: "2026-12-12T10:00:00.000Z",
  precioTotal: 90000,
}
const post = (b: unknown = body) =>
  new NextRequest("http://test.local/api/hospitalidad/reservas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(b),
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getAuthContext).mockResolvedValue({
    ok: true,
    auth: { userId: 1, email: "a@test.local", rol: "administrador", empresaId: 7 },
  } as never)
  m.habitacion.findFirst.mockResolvedValue({ id: 21 })
  m.cliente.findFirst.mockResolvedValue({ id: 11 })
  m.reservaHotel.findFirst.mockResolvedValue(null)
  m.reservaHotel.create.mockImplementation(async ({ data }: any) => ({ id: 500, ...data }))
  m.cerraduraIoT.findFirst.mockResolvedValue({ id: 31, proveedor: "Mock" })
  generarLlaveTemporal.mockResolvedValue({ pinCode: "654321" })
})

describe("POST /api/hospitalidad/reservas — tenant scope", () => {
  it("habitación de otra empresa → 404, sin reserva ni PIN", async () => {
    m.habitacion.findFirst.mockResolvedValue(null)
    const res = await POST(post())
    expect(res.status).toBe(404)
    expect(m.habitacion.findFirst.mock.calls[0][0].where).toEqual({ id: 21, empresaId: 7 })
    expect(m.reservaHotel.create).not.toHaveBeenCalled()
    expect(m.cerraduraIoT.findFirst).not.toHaveBeenCalled()
    expect(generarLlaveTemporal).not.toHaveBeenCalled()
    expect(JSON.stringify(await res.json())).not.toContain("654321")
  })

  it("cliente de otra empresa → 404, sin reserva ni PIN", async () => {
    m.cliente.findFirst.mockResolvedValue(null)
    const res = await POST(post())
    expect(res.status).toBe(404)
    expect(m.cliente.findFirst.mock.calls[0][0].where).toEqual({ id: 11, deletedAt: null, empresaId: 7 })
    expect(m.reservaHotel.create).not.toHaveBeenCalled()
    expect(generarLlaveTemporal).not.toHaveBeenCalled()
  })

  it("cerradura de otra empresa en esa habitación → no se genera ni devuelve PIN", async () => {
    m.cerraduraIoT.findFirst.mockResolvedValue(null) // filtrada por empresaId
    const res = await POST(post())
    expect(res.status).toBe(200)
    expect(m.cerraduraIoT.findFirst.mock.calls[0][0].where).toEqual({ habitacionId: 21, empresaId: 7 })
    const json = await res.json()
    expect(json).toMatchObject({ llaveGenerada: false, pinTemporal: null })
    expect(generarLlaveTemporal).not.toHaveBeenCalled()
  })

  it("happy path: todo de la empresa → crea reserva con empresaId de sesión y devuelve PIN", async () => {
    const res = await POST(post())
    expect(res.status).toBe(200)
    expect(m.reservaHotel.create.mock.calls[0][0].data).toMatchObject({ empresaId: 7, clienteId: 11, habitacionId: 21 })
    expect(generarLlaveTemporal).toHaveBeenCalledWith(7, 500, 31)
    expect(await res.json()).toMatchObject({ llaveGenerada: true, pinTemporal: "654321" })
  })

  it("body inválido → 400 sin consultar nada", async () => {
    const res = await POST(post({ clienteId: "x" }))
    expect(res.status).toBe(400)
    expect(m.habitacion.findFirst).not.toHaveBeenCalled()
    expect(m.reservaHotel.create).not.toHaveBeenCalled()
  })
})

describe("GET /api/hospitalidad/reservas", () => {
  it("lista solo reservas de la empresa de la sesión", async () => {
    m.reservaHotel.findMany.mockResolvedValue([])
    const res = await GET(new NextRequest("http://test.local/api/hospitalidad/reservas?estado=Confirmada"))
    expect(res.status).toBe(200)
    expect(m.reservaHotel.findMany.mock.calls[0][0].where).toEqual({ empresaId: 7, estado: "Confirmada" })
  })
})
