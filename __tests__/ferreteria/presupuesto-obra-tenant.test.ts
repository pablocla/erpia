/**
 * FerreteriaService.crearPresupuestoObra — P0 multi-tenant.
 * Cliente y productos deben pertenecer a la empresa de la sesión; si no → 404 y no se crea la OT.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

const { crearOrden } = vi.hoisted(() => ({ crearOrden: vi.fn() }))
vi.mock("@/lib/ot/ot-service", () => {
  class OTRecursoNoEncontradoError extends Error {
    readonly status = 404
    constructor(message: string) {
      super(message)
      this.name = "OTRecursoNoEncontradoError"
    }
  }
  return {
    OTService: class {
      crearOrden = crearOrden
    },
    OTRecursoNoEncontradoError,
  }
})
import { OTRecursoNoEncontradoError } from "@/lib/ot/ot-service"
vi.mock("@/lib/prisma", () => ({
  prisma: {
    cliente: { findFirst: vi.fn() },
    producto: { findMany: vi.fn() },
  },
}))
vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
}))

import { prisma } from "@/lib/prisma"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { FerreteriaService, RecursoNoEncontradoError } from "@/lib/ferreteria/ferreteria-service"
import { POST } from "@/app/api/ferreteria/presupuestos/route"

const EMPRESA_A = 1
const service = new FerreteriaService()

const input = {
  clienteId: 10,
  nombreObra: "Casa Pérez",
  items: [
    { productoId: 100, nombre: "Cemento", unidad: "bolsa" as const, cantidad: 5, precioUnitario: 8000 },
    { productoId: 101, nombre: "Hierro 8mm", unidad: "barra" as const, cantidad: 10, precioUnitario: 5000 },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  crearOrden.mockResolvedValue({ id: 900, empresaId: EMPRESA_A })
})

describe("FerreteriaService.crearPresupuestoObra", () => {
  it("camino feliz: delega en OTService.crearOrden (que valida cliente y productos de la empresa)", async () => {
    const res = await service.crearPresupuestoObra(EMPRESA_A, input)

    expect(res).toMatchObject({ id: 900 })
    expect(crearOrden).toHaveBeenCalledTimes(1)
    expect(crearOrden).toHaveBeenCalledWith(
      EMPRESA_A,
      expect.objectContaining({ clienteId: 10, estado: "PRESUPUESTADO", titulo: "Obra: Casa Pérez" }),
    )
  })

  it("ítems sin productoId (texto libre) se delegan igual a OTService.crearOrden", async () => {

    await service.crearPresupuestoObra(EMPRESA_A, {
      clienteId: 10,
      items: [{ nombre: "Mano de obra", unidad: "unidad", cantidad: 1, precioUnitario: 1000 }],
    })

    expect(prisma.producto.findMany).not.toHaveBeenCalled()
    expect(crearOrden).toHaveBeenCalledTimes(1)
  })

  it("cross-tenant: el error 404 de OTService (cliente/producto de otra empresa) se propaga como RecursoNoEncontradoError", async () => {
    crearOrden.mockRejectedValueOnce(new OTRecursoNoEncontradoError("Cliente no encontrado"))

    await expect(service.crearPresupuestoObra(EMPRESA_A, input)).rejects.toBeInstanceOf(RecursoNoEncontradoError)
    await expect(
      Promise.reject(new OTRecursoNoEncontradoError("x")),
    ).rejects.toBeInstanceOf(RecursoNoEncontradoError)
  })
})

describe("POST /api/ferreteria/presupuestos", () => {
  const post = (body: unknown) =>
    new NextRequest("http://test.local/api/ferreteria/presupuestos", {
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

  it("404 si OTService rechaza por cliente/producto de otra empresa", async () => {
    crearOrden.mockRejectedValueOnce(new OTRecursoNoEncontradoError("Producto no encontrado"))

    const res = await POST(post(input))

    expect(res.status).toBe(404)
  })

  it("201 en el camino feliz usando el empresaId de getAuthContext", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce({ id: 10 } as never)
    vi.mocked(prisma.producto.findMany).mockResolvedValueOnce([{ id: 100 }, { id: 101 }] as never)

    const res = await POST(post(input))

    expect(res.status).toBe(201)
    expect(crearOrden).toHaveBeenCalledWith(EMPRESA_A, expect.anything())
  })
})