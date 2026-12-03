/**
 * P0 multi-tenant — OTService.crearOrden (G1 del plan de Taller):
 *  - clienteId y productoId deben ser de la empresa → 404 y no se crea la OT.
 *  - El descuento de stock usa updateMany con {id, empresaId}.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { OTService, OTRecursoNoEncontradoError } from "@/lib/ot/ot-service"
import { POST as postOt } from "@/app/api/ot/route"
import { POST as postTaller } from "@/app/api/taller/vehiculos/route"

const m = mockPrismaClient as any
const model = () => ({ findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), count: vi.fn() })
m.ordenServicio = m.ordenServicio ?? model()
const EMPRESA_A = 1
const service = new OTService()

const input = {
  clienteId: 10,
  titulo: "Service",
  items: [
    { productoId: 100, descripcion: "Filtro", cantidad: 2, precioUnitario: 5000, tipo: "REPUESTO" as const },
    { descripcion: "Mano de obra", cantidad: 1, precioUnitario: 20000, tipo: "MANO_OBRA" as const },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  m.$transaction.mockImplementation(async (fn: any) => fn(m))
  m.cliente.findFirst.mockResolvedValue({ id: 10 })
  m.producto.findMany.mockResolvedValue([{ id: 100, tipoProducto: "producto" }])
  m.ordenServicio.count.mockResolvedValue(0)
  m.ordenServicio.create.mockImplementation(async ({ data }: any) => ({ id: 900, ...data }))
  m.producto.updateMany.mockResolvedValue({ count: 1 })
})

describe("OTService.crearOrden — aislamiento tenant", () => {
  it("camino feliz: crea la OT y descuenta stock con {id, empresaId}", async () => {
    const res = await service.crearOrden(EMPRESA_A, input)

    expect(res).toMatchObject({ id: 900, empresaId: EMPRESA_A })
    expect(m.cliente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 10, empresaId: EMPRESA_A } }),
    )
    expect(m.producto.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: [100] }, empresaId: EMPRESA_A } }),
    )
    expect(m.producto.updateMany).toHaveBeenCalledWith({
      where: { id: 100, empresaId: EMPRESA_A },
      data: { stock: { decrement: 2 } },
    })
    expect(m.producto.update).not.toHaveBeenCalled()
  })

  it("cross-tenant: cliente de otra empresa → error 404 y no crea la OT ni toca stock", async () => {
    m.cliente.findFirst.mockResolvedValueOnce(null)

    await expect(service.crearOrden(EMPRESA_A, input)).rejects.toBeInstanceOf(OTRecursoNoEncontradoError)
    expect(m.ordenServicio.create).not.toHaveBeenCalled()
    expect(m.producto.updateMany).not.toHaveBeenCalled()
  })

  it("cross-tenant: producto de otra empresa → error 404 y no crea la OT ni descuenta stock de B", async () => {
    m.producto.findMany.mockResolvedValueOnce([]) // 100 pertenece a B

    await expect(service.crearOrden(EMPRESA_A, input)).rejects.toMatchObject({ status: 404 })
    expect(m.ordenServicio.create).not.toHaveBeenCalled()
    expect(m.producto.updateMany).not.toHaveBeenCalled()
    expect(m.producto.update).not.toHaveBeenCalled()
  })

  it("no descuenta stock de productos tipo servicio", async () => {
    m.producto.findMany.mockResolvedValueOnce([{ id: 100, tipoProducto: "servicio" }])

    await service.crearOrden(EMPRESA_A, input)

    expect(m.producto.updateMany).not.toHaveBeenCalled()
  })
})

describe("Rutas que llaman a crearOrden — mapeo a 404", () => {
  const req = (url: string, body: unknown) =>
    new NextRequest(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })

  beforeEach(() => {
    vi.mocked(getAuthContext).mockResolvedValue({
      ok: true,
      auth: { userId: 1, email: "a@test.local", rol: "administrador", empresaId: EMPRESA_A },
    } as never)
  })

  it("POST /api/ot: 404 si el producto es de otra empresa", async () => {
    m.producto.findMany.mockResolvedValueOnce([])
    const res = await postOt(req("http://test.local/api/ot", input))
    expect(res.status).toBe(404)
    expect(m.ordenServicio.create).not.toHaveBeenCalled()
  })

  it("POST /api/taller/vehiculos: 404 si el cliente es de otra empresa", async () => {
    m.cliente.findFirst.mockResolvedValueOnce(null)
    const res = await postTaller(
      req("http://test.local/api/taller/vehiculos", {
        clienteId: 10,
        patente: "AB123CD",
        marca: "Ford",
        fallaReportada: "No arranca",
        items: [],
      }),
    )
    expect(res.status).toBe(404)
    expect(m.ordenServicio.create).not.toHaveBeenCalled()
  })
})