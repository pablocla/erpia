/**
 * P0 demo bar: aislamiento tenant en POST /api/hospitalidad y PATCH /api/cocina,
 * comandas nuevas nacen enviada_cocina (visibles en KDS) y /api/menu-publico pública solo GET.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { POST as crearComanda } from "@/app/api/hospitalidad/route"
import { PATCH as patchCocina } from "@/app/api/cocina/route"
import { GET as menuPublico } from "@/app/api/menu-publico/[empresaId]/route"
import { middleware } from "@/middleware"

const authAs = (empresaId: number) =>
  vi.mocked(getAuthContext).mockResolvedValue({
    ok: true,
    auth: { userId: 1, email: "mozo@test.local", rol: "administrador", empresaId },
  } as never)

const json = (url: string, method: string, body: unknown) =>
  new NextRequest(`http://test.local${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  authAs(7)
})

describe("POST /api/hospitalidad", () => {
  it("crea la comanda en enviada_cocina con la mesa de la empresa", async () => {
    mockPrismaClient.mesa.findFirst.mockResolvedValue({ id: 31 })
    mockPrismaClient.producto.findMany.mockResolvedValue([{ id: 100, nombre: "IPA Pinta", precioVenta: 4500 }])
    mockPrismaClient.comanda.create.mockImplementation(async ({ data }: any) => ({ id: 1, ...data }))
    mockPrismaClient.mesa.update.mockResolvedValue({})

    const res = await crearComanda(json("/api/hospitalidad", "POST", { mesaId: 31, lineas: [{ productoId: 100, cantidad: 2 }] }))
    expect(res.status).toBe(201)
    expect(mockPrismaClient.mesa.findFirst.mock.calls[0][0].where).toEqual({ id: 31, salon: { empresaId: 7 } })
    expect(mockPrismaClient.comanda.create.mock.calls[0][0].data.estado).toBe("enviada_cocina")
  })

  it("mesa de otra empresa → 404 y no crea nada", async () => {
    mockPrismaClient.mesa.findFirst.mockResolvedValue(null)
    const res = await crearComanda(json("/api/hospitalidad", "POST", { mesaId: 999, lineas: [{ nombre: "X", precio: 1, cantidad: 1 }] }))
    expect(res.status).toBe(404)
    expect(mockPrismaClient.comanda.create).not.toHaveBeenCalled()
    expect(mockPrismaClient.mesa.update).not.toHaveBeenCalled()
  })
})

describe("PATCH /api/cocina", () => {
  it("línea propia se actualiza", async () => {
    mockPrismaClient.lineaComanda.findFirst.mockResolvedValue({ id: 5 })
    mockPrismaClient.lineaComanda.update.mockResolvedValue({})
    mockPrismaClient.lineaComanda.findUnique.mockResolvedValue({ id: 5, comandaId: 1 })
    mockPrismaClient.lineaComanda.findMany.mockResolvedValue([{ id: 5, estado: "pendiente" }])
    mockPrismaClient.comanda.findUnique.mockResolvedValue({ id: 1, estado: "enviada_cocina" })
    mockPrismaClient.comanda.update.mockResolvedValue({})
    const res = await patchCocina(json("/api/cocina", "PATCH", { tipo: "linea", lineaId: 5, estado: "lista" }))
    expect(res.status).toBe(200)
    expect(mockPrismaClient.lineaComanda.findFirst.mock.calls[0][0].where).toEqual({
      id: 5,
      comanda: { mesa: { salon: { empresaId: 7 } } },
    })
    expect(mockPrismaClient.lineaComanda.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { estado: "lista" } })
  })

  it("línea de otra empresa → 404 sin update", async () => {
    mockPrismaClient.lineaComanda.findFirst.mockResolvedValue(null)
    const res = await patchCocina(json("/api/cocina", "PATCH", { tipo: "linea", lineaId: 77, estado: "lista" }))
    expect(res.status).toBe(404)
    expect(mockPrismaClient.lineaComanda.update).not.toHaveBeenCalled()
  })

  it("comanda de otra empresa → 404 sin update", async () => {
    mockPrismaClient.comanda.findFirst.mockResolvedValue(null)
    const res = await patchCocina(json("/api/cocina", "PATCH", { tipo: "comanda", comandaId: 77, estado: "lista" }))
    expect(res.status).toBe(404)
    expect(mockPrismaClient.comanda.update).not.toHaveBeenCalled()
    expect(mockPrismaClient.lineaComanda.updateMany).not.toHaveBeenCalled()
  })
})

describe("/api/menu-publico pública (solo GET)", () => {
  it("middleware deja pasar GET /api/menu-publico/{id} sin Bearer", async () => {
    const res = await middleware(new NextRequest("http://test.local/api/menu-publico/7"))
    expect(res.status).toBe(200)
  })

  it("middleware sigue exigiendo Bearer para POST y para otras rutas", async () => {
    const post = await middleware(new NextRequest("http://test.local/api/menu-publico/7", { method: "POST" }))
    expect(post.status).toBe(401)
    const otra = await middleware(new NextRequest("http://test.local/api/menu-publico/7/admin"))
    expect(otra.status).toBe(401)
    const hosp = await middleware(new NextRequest("http://test.local/api/hospitalidad"))
    expect(hosp.status).toBe(401)
  })

  it("GET filtra por empresa y no expone teléfono", async () => {
    mockPrismaClient.empresa.findUnique.mockResolvedValue({ id: 7, nombre: "Bar" })
    mockPrismaClient.producto.findMany.mockResolvedValue([
      { id: 1, nombre: "IPA", descripcion: null, precioVenta: 4500, categoria: null },
    ])
    const res = await menuPublico(new NextRequest("http://test.local/api/menu-publico/7"), {
      params: Promise.resolve({ empresaId: "7" }),
    })
    expect(res.status).toBe(200)
    expect(mockPrismaClient.producto.findMany.mock.calls[0][0].where).toMatchObject({ empresaId: 7, esPlato: true, activo: true })
    const body = await res.json()
    expect(body.empresa).toEqual({ id: 7, nombre: "Bar" })
  })

  it("empresa sin carta publicada → 404 sin nombre (no enumera empresas)", async () => {
    mockPrismaClient.empresa.findUnique.mockResolvedValue({ id: 8, nombre: "Otra SA" })
    mockPrismaClient.producto.findMany.mockResolvedValue([])
    const res = await menuPublico(new NextRequest("http://test.local/api/menu-publico/8"), {
      params: Promise.resolve({ empresaId: "8" }),
    })
    expect(res.status).toBe(404)
    expect(JSON.stringify(await res.json())).not.toContain("Otra SA")
  })
})
