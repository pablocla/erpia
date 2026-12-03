/**
 * Loop mozo/KDS: carta real, POST /api/hospitalidad con productoId usa precio de DB y suma a la
 * comanda abierta; KDS deriva estación de la categoría persistida y filtra por estación.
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
import { GET as kds } from "@/app/api/cocina/route"
import { GET as carta } from "@/app/api/hospitalidad/carta/route"
import { estacionDeCategoria } from "@/lib/hospitalidad/estaciones"

const req = (url: string, method = "GET", body?: unknown) =>
  new NextRequest(`http://test.local${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getAuthContext).mockResolvedValue({
    ok: true,
    auth: { userId: 1, email: "mozo@bar.test", rol: "administrador", empresaId: 7 },
  } as never)
})

describe("estacionDeCategoria", () => {
  it("deriva barra/cocina/postres de nombres reales (plural, acentos, padre)", () => {
    expect(estacionDeCategoria({ nombre: "Cervezas tiradas" })).toBe("barra")
    expect(estacionDeCategoria({ nombre: "Tragos" })).toBe("barra")
    expect(estacionDeCategoria({ nombre: "Cafetería" })).toBe("barra")
    expect(estacionDeCategoria({ nombre: "Postres" })).toBe("postres")
    expect(estacionDeCategoria({ nombre: "Burgers" })).toBe("cocina")
    expect(estacionDeCategoria({ nombre: "IPA", parent: { nombre: "Cervezas" } })).toBe("barra")
    expect(estacionDeCategoria(null)).toBe("cocina")
  })
})

describe("POST /api/hospitalidad (mozo)", () => {
  it("con productoId: precio de DB (ignora el del cliente) y suma a la comanda abierta", async () => {
    mockPrismaClient.mesa.findFirst.mockResolvedValue({ id: 31, numero: 4 })
    mockPrismaClient.producto.findMany.mockResolvedValue([{ id: 200, nombre: "Fernet con coca", precioVenta: 7500 }])
    mockPrismaClient.comanda.findFirst.mockResolvedValue({ id: 900 })
    mockPrismaClient.lineaComanda.createMany.mockResolvedValue({ count: 1 })
    mockPrismaClient.comanda.update.mockResolvedValue({})
    mockPrismaClient.mesa.update.mockResolvedValue({})

    const res = await crearComanda(req("/api/hospitalidad", "POST", { mesaId: 31, lineas: [{ productoId: 200, cantidad: 1, precio: 1 }] }))
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json).toMatchObject({ success: true, comanda: { id: 900 }, agregadaAComandaAbierta: true, total: 7500 })
    expect(mockPrismaClient.lineaComanda.createMany.mock.calls[0][0].data[0]).toMatchObject({ comandaId: 900, precio: 7500 })
    expect(mockPrismaClient.producto.findMany.mock.calls[0][0].where).toMatchObject({ empresaId: 7 })
  })

  it("producto de otra empresa → 404", async () => {
    mockPrismaClient.mesa.findFirst.mockResolvedValue({ id: 31, numero: 4 })
    mockPrismaClient.producto.findMany.mockResolvedValue([])
    const res = await crearComanda(req("/api/hospitalidad", "POST", { mesaId: 31, lineas: [{ productoId: 999, cantidad: 1 }] }))
    expect(res.status).toBe(404)
    expect(mockPrismaClient.comanda.create).not.toHaveBeenCalled()
    expect(mockPrismaClient.lineaComanda.createMany).not.toHaveBeenCalled()
  })
})

describe("GET /api/cocina con estación", () => {
  const comandas = [
    {
      id: 1,
      estado: "enviada_cocina",
      mesa: { id: 31, numero: 4 },
      lineas: [
        { id: 10, nombre: "IPA Pinta", estado: "pendiente", producto: { categoria: { nombre: "Cervezas tiradas", parent: null } } },
        { id: 11, nombre: "Papas cheddar", estado: "pendiente", producto: { categoria: { nombre: "Para picar", parent: null } } },
      ],
    },
    {
      id: 2,
      estado: "enviada_cocina",
      mesa: { id: 32, numero: 5 },
      lineas: [{ id: 12, nombre: "Burger", estado: "pendiente", producto: { categoria: { nombre: "Burgers", parent: null } } }],
    },
  ]

  it("?estacion=barra devuelve solo líneas de barra y comandas con algo para barra", async () => {
    mockPrismaClient.comanda.findMany.mockResolvedValue(comandas)
    const res = await kds(req("/api/cocina?estacion=barra"))
    const json = await res.json()
    expect(json.data).toHaveLength(1)
    expect(json.data[0].lineas).toEqual([expect.objectContaining({ id: 10, estacion: "barra" })])
    expect(mockPrismaClient.comanda.findMany.mock.calls[0][0].where.mesa).toEqual({ salon: { empresaId: 7 } })
  })

  it("sin filtro: todas las líneas con su estación", async () => {
    mockPrismaClient.comanda.findMany.mockResolvedValue(comandas)
    const json = await (await kds(req("/api/cocina"))).json()
    expect(json.data.flatMap((c: any) => c.lineas.map((l: any) => l.estacion))).toEqual(["barra", "cocina", "cocina"])
  })

  it("estación inválida → 400", async () => {
    const res = await kds(req("/api/cocina?estacion=hackeo"))
    expect(res.status).toBe(400)
  })
})

describe("GET /api/hospitalidad/carta", () => {
  it("carta real de la empresa con estación", async () => {
    mockPrismaClient.producto.findMany.mockResolvedValue([
      { id: 200, nombre: "Fernet con coca", precioVenta: 7500, categoria: { id: 3, nombre: "Tragos", orden: 2, parent: null } },
    ])
    const json = await (await carta(req("/api/hospitalidad/carta"))).json()
    expect(json.productos[0]).toMatchObject({ id: 200, precio: 7500, estacion: "barra", categoriaNombre: "Tragos" })
    expect(mockPrismaClient.producto.findMany.mock.calls[0][0].where).toMatchObject({ empresaId: 7, esPlato: true, activo: true })
  })
})
