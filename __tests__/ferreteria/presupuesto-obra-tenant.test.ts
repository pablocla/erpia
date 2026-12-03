/**
 * FerreteriaService.crearPresupuestoObra — P0 multi-tenant.
 * Cliente y productos deben pertenecer a la empresa de la sesión; si no → 404 y no se crea la OT.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

const { crearOrden } = vi.hoisted(() => ({ crearOrden: vi.fn() }))
vi.mock("@/lib/ot/ot-service", () => ({
  OTService: class {
    crearOrden = crearOrden
  },
}))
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
  it("camino feliz: cliente y productos de la empresa → crea la OT presupuestada", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce({ id: 10 } as never)
    vi.mocked(prisma.producto.findMany).mockResolvedValueOnce([{ id: 100 }, { id: 101 }] as never)

    const res = await service.crearPresupuestoObra(EMPRESA_A, input)

    expect(res).toMatchObject({ id: 900 })
    expect(prisma.cliente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 10, empresaId: EMPRESA_A } }),
    )
    expect(prisma.producto.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: [100, 101] }, empresaId: EMPRESA_A } }),
    )
    expect(crearOrden).toHaveBeenCalledTimes(1)
    expect(crearOrden).toHaveBeenCalledWith(
      EMPRESA_A,
      expect.objectContaining({ clienteId: 10, estado: "PRESUPUESTADO", titulo: "Obra: Casa Pérez" }),
    )
  })

  it("ítems sin productoId (texto libre) no consultan productos", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce({ id: 10 } as never)

    await service.crearPresupuestoObra(EMPRESA_A, {
      clienteId: 10,
      items: [{ nombre: "Mano de obra", unidad: "unidad", cantidad: 1, precioUnitario: 1000 }],
    })

    expect(prisma.producto.findMany).not.toHaveBeenCalled()
    expect(crearOrden).toHaveBeenCalledTimes(1)
  })

  it("cross-tenant: cliente de otra empresa → 404 y no crea nada", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce(null)

    await expect(service.crearPresupuestoObra(EMPRESA_A, input)).rejects.toBeInstanceOf(RecursoNoEncontradoError)
    expect(prisma.cliente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 10, empresaId: EMPRESA_A } }),
    )
    expect(crearOrden).not.toHaveBeenCalled()
  })

  it("cross-tenant: un producto de otra empresa entre los ítems → 404 y no crea nada", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce({ id: 10 } as never)
    vi.mocked(prisma.producto.findMany).mockResolvedValueOnce([{ id: 100 }] as never) // 101 es de B

    await expect(service.crearPresupuestoObra(EMPRESA_A, input)).rejects.toMatchObject({ status: 404 })
    expect(crearOrden).not.toHaveBeenCalled()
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

  it("404 si el cliente es de otra empresa, sin crear la OT", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce(null)

    const res = await POST(post(input))

    expect(res.status).toBe(404)
    expect(crearOrden).not.toHaveBeenCalled()
  })

  it("404 si algún producto es de otra empresa, sin crear la OT", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce({ id: 10 } as never)
    vi.mocked(prisma.producto.findMany).mockResolvedValueOnce([{ id: 100 }] as never)

    const res = await POST(post(input))

    expect(res.status).toBe(404)
    expect(crearOrden).not.toHaveBeenCalled()
  })

  it("201 en el camino feliz usando el empresaId de getAuthContext", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce({ id: 10 } as never)
    vi.mocked(prisma.producto.findMany).mockResolvedValueOnce([{ id: 100 }, { id: 101 }] as never)

    const res = await POST(post(input))

    expect(res.status).toBe(201)
    expect(crearOrden).toHaveBeenCalledWith(EMPRESA_A, expect.anything())
  })
})