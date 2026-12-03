/**
 * Loop 1 bar demo: QR por mesa → carrito → Comanda real (enviada_cocina) → KDS.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import { mockPrismaClient } from "../setup"
import { GET as getMenu } from "@/app/api/public/menu/[empresaId]/route"
import { POST as postPedido } from "@/app/api/public/menu/[empresaId]/pedido/route"
import { POST as selfOrderLegacy } from "@/app/api/hospitalidad/self-order/route"
import { pathQrMesa, validarLineasPedido } from "@/lib/hospitalidad/comanda-mesa-service"

const params = (empresaId: string) => ({ params: Promise.resolve({ empresaId }) })
let ip = 0
const req = (url: string, body?: unknown) =>
  new NextRequest(`http://test.local${url}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${++ip}` },
    body: body ? JSON.stringify(body) : undefined,
  })

beforeEach(() => {
  vi.clearAllMocks()
  mockPrismaClient.empresa.findUnique.mockResolvedValue({ id: 7, nombre: "Cervecería Demo" })
  mockPrismaClient.mesa.findMany.mockResolvedValue([
    { id: 31, numero: 4, salonId: 3, salon: { nombre: "Salón" } },
  ])
  mockPrismaClient.mesa.findFirst.mockResolvedValue({ id: 31, numero: 4 })
  mockPrismaClient.producto.findMany.mockResolvedValue([
    { id: 100, nombre: "IPA Pinta", precioVenta: 4500 },
    { id: 101, nombre: "Papas cheddar", precioVenta: 6000 },
  ])
  mockPrismaClient.comanda.create.mockImplementation(async ({ data }: any) => ({
    id: 555,
    estado: data.estado,
    lineas: data.lineas.create,
    mesa: { id: 31, numero: 4 },
  }))
  mockPrismaClient.mesa.update.mockResolvedValue({})
  mockPrismaClient.comanda.findFirst.mockResolvedValue(null)
  // carta publicada + opt-in menu_qr_pedidos (como el bar demo sembrado)
  mockPrismaClient.producto.count.mockResolvedValue(27)
  mockPrismaClient.featureEmpresa.findUnique.mockResolvedValue({ activado: true })
})

describe("carta QR por mesa", () => {
  it("POST pedido crea comanda enviada_cocina con precios de DB y ocupa la mesa", async () => {
    const res = await postPedido(
      req("/api/public/menu/7/pedido", {
        mesa: 4,
        items: [
          { productoId: 100, cantidad: 2 },
          { productoId: 101, cantidad: 1, notas: "sin sal" },
        ],
      }),
      params("7"),
    )
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json).toMatchObject({ ok: true, comandaId: 555, mesa: 4, totalItems: 3, total: 15000 })

    const data = mockPrismaClient.comanda.create.mock.calls[0][0].data
    expect(data.estado).toBe("enviada_cocina")
    expect(data.mesaId).toBe(31)
    expect(data.lineas.create[0]).toMatchObject({ productoId: 100, nombre: "IPA Pinta", precio: 4500, cantidad: 2 })
    // mesa y productos se buscan SIEMPRE con el empresaId de la URL
    expect(mockPrismaClient.mesa.findMany.mock.calls[0][0].where.salon.empresaId).toBe(7)
    expect(mockPrismaClient.producto.findMany.mock.calls[0][0].where).toMatchObject({ empresaId: 7, esPlato: true, activo: true })
    expect(mockPrismaClient.mesa.update).toHaveBeenCalledWith({ where: { id: 31 }, data: { estado: "ocupada" } })
  })

  it("rechaza mesa de otra empresa (404) sin crear comanda", async () => {
    mockPrismaClient.mesa.findMany.mockResolvedValue([])
    const res = await postPedido(req("/api/public/menu/8/pedido", { mesa: 4, items: [{ productoId: 100, cantidad: 1 }] }), params("8"))
    expect(res.status).toBe(404)
    expect(mockPrismaClient.comanda.create).not.toHaveBeenCalled()
  })

  it("rechaza producto de otra empresa / no publicado (404)", async () => {
    mockPrismaClient.producto.findMany.mockResolvedValue([{ id: 100, nombre: "IPA", precioVenta: 4500 }])
    const res = await postPedido(
      req("/api/public/menu/7/pedido", { mesa: 4, items: [{ productoId: 100, cantidad: 1 }, { productoId: 999, cantidad: 1 }] }),
      params("7"),
    )
    expect(res.status).toBe(404)
    expect(mockPrismaClient.comanda.create).not.toHaveBeenCalled()
  })

  it("valida cantidades e items vacíos (400)", async () => {
    expect(validarLineasPedido([]).ok).toBe(false)
    expect(validarLineasPedido([{ productoId: 1, cantidad: 0 }]).ok).toBe(false)
    expect(validarLineasPedido([{ productoId: 1, cantidad: 99 }]).ok).toBe(false)
    const res = await postPedido(req("/api/public/menu/7/pedido", { mesa: 4, items: [] }), params("7"))
    expect(res.status).toBe(400)
  })

  it("mesa ambigua entre salones sin salón → 409", async () => {
    mockPrismaClient.mesa.findMany.mockResolvedValue([
      { id: 31, numero: 4, salonId: 3, salon: { nombre: "Salón" } },
      { id: 41, numero: 4, salonId: 5, salon: { nombre: "Patio" } },
    ])
    const res = await getMenu(req("/api/public/menu/7?mesa=4"), params("7"))
    expect(res.status).toBe(409)
  })

  it("GET carta con mesa válida devuelve mesa y platos", async () => {
    mockPrismaClient.producto.findMany.mockResolvedValue([
      { id: 100, nombre: "IPA Pinta", descripcion: null, precioVenta: 4500, categoria: { id: 1, nombre: "Cervezas", orden: 1 } },
    ])
    const res = await getMenu(req("/api/public/menu/7?mesa=4"), params("7"))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.mesa).toEqual({ id: 31, numero: 4, salonNombre: "Salón" })
    expect(json.platos[0]).toMatchObject({ id: 100, precioVenta: 4500, categoriaNombre: "Cervezas" })
  })

  it("empresa inexistente → 404", async () => {
    mockPrismaClient.empresa.findUnique.mockResolvedValue(null)
    const res = await getMenu(req("/api/public/menu/999"), params("999"))
    expect(res.status).toBe(404)
  })

  it("si la mesa ya tiene comanda abierta, suma líneas a esa comanda y la reenvía a cocina", async () => {
    mockPrismaClient.comanda.findFirst.mockResolvedValue({ id: 900 })
    mockPrismaClient.producto.findMany.mockResolvedValue([{ id: 100, nombre: "IPA Pinta", precioVenta: 4500 }])
    mockPrismaClient.lineaComanda.createMany.mockResolvedValue({ count: 1 })
    mockPrismaClient.comanda.update.mockResolvedValue({})
    const res = await postPedido(req("/api/public/menu/7/pedido", { mesa: 4, items: [{ productoId: 100, cantidad: 1 }] }), params("7"))
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json).toMatchObject({ comandaId: 900, agregadaAComandaAbierta: true, totalItems: 1, total: 4500 })
    expect(mockPrismaClient.comanda.create).not.toHaveBeenCalled()
    expect(mockPrismaClient.lineaComanda.createMany.mock.calls[0][0].data[0]).toMatchObject({ comandaId: 900, productoId: 100, precio: 4500 })
    expect(mockPrismaClient.comanda.update).toHaveBeenCalledWith({ where: { id: 900 }, data: { estado: "enviada_cocina" } })
  })

  it("alias bar-demo resuelve por CUIT DEMO-BAR-0001", async () => {
    mockPrismaClient.producto.findMany.mockResolvedValue([])
    const res = await getMenu(req("/api/public/menu/bar-demo?mesa=4"), params("bar-demo"))
    expect(res.status).toBe(200)
    expect(mockPrismaClient.empresa.findUnique.mock.calls[0][0].where).toEqual({ cuit: "DEMO-BAR-0001" })
  })

  it("slug desconocido → 404", async () => {
    const res = await getMenu(req("/api/public/menu/otro-slug"), params("otro-slug"))
    expect(res.status).toBe(404)
    expect(mockPrismaClient.empresa.findUnique).not.toHaveBeenCalled()
  })

  it("bar demo con flag: GET devuelve pedidosHabilitados=true y consulta la flag de SU empresa", async () => {
    const res = await getMenu(req("/api/public/menu/bar-demo?mesa=4"), params("bar-demo"))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.pedidosHabilitados).toBe(true)
    expect(json.mesa).toMatchObject({ numero: 4 })
    expect(mockPrismaClient.featureEmpresa.findUnique.mock.calls[0][0].where).toEqual({
      empresaId_featureKey: { empresaId: 7, featureKey: "menu_qr_pedidos" },
    })
  })

  it("tenant SIN flag menu_qr_pedidos: POST pedido → 403 y no crea ni suma nada", async () => {
    mockPrismaClient.featureEmpresa.findUnique.mockResolvedValue(null)
    const res = await postPedido(req("/api/public/menu/7/pedido", { mesa: 4, items: [{ productoId: 100, cantidad: 1 }] }), params("7"))
    expect(res.status).toBe(403)
    expect(mockPrismaClient.comanda.create).not.toHaveBeenCalled()
    expect(mockPrismaClient.lineaComanda.createMany).not.toHaveBeenCalled()
    expect(mockPrismaClient.mesa.update).not.toHaveBeenCalled()
  })

  it("flag explícitamente apagada (activado=false) también rechaza", async () => {
    mockPrismaClient.featureEmpresa.findUnique.mockResolvedValue({ activado: false })
    const res = await postPedido(req("/api/public/menu/7/pedido", { mesa: 4, items: [{ productoId: 100, cantidad: 1 }] }), params("7"))
    expect(res.status).toBe(403)
    expect(mockPrismaClient.comanda.create).not.toHaveBeenCalled()
  })

  it("tenant SIN flag: GET carta solo lectura (pedidosHabilitados=false, sin mesa)", async () => {
    mockPrismaClient.featureEmpresa.findUnique.mockResolvedValue(null)
    mockPrismaClient.producto.findMany.mockResolvedValue([
      { id: 100, nombre: "IPA Pinta", descripcion: null, precioVenta: 4500, categoria: null },
    ])
    const res = await getMenu(req("/api/public/menu/7?mesa=4"), params("7"))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.pedidosHabilitados).toBe(false)
    expect(json.mesa).toBeNull()
    expect(json.platos).toHaveLength(1)
  })

  it("empresa sin carta publicada → 404 sin nombre (no lista empresas por id)", async () => {
    mockPrismaClient.empresa.findUnique.mockResolvedValue({ id: 8, nombre: "Otra SA" })
    mockPrismaClient.producto.count.mockResolvedValue(0)
    const get = await getMenu(req("/api/public/menu/8"), params("8"))
    expect(get.status).toBe(404)
    expect(JSON.stringify(await get.json())).not.toContain("Otra SA")
    const post = await postPedido(req("/api/public/menu/8/pedido", { mesa: 1, items: [{ productoId: 1, cantidad: 1 }] }), params("8"))
    expect(post.status).toBe(404)
    expect(mockPrismaClient.comanda.create).not.toHaveBeenCalled()
  })

  it("self-order legacy ya no miente: 410", async () => {
    const res = await selfOrderLegacy()
    expect(res.status).toBe(410)
  })

  it("pathQrMesa agrega salón solo si el número se repite", () => {
    expect(pathQrMesa(7, { numero: 4, salonId: 3 }, false)).toBe("/menu/7?mesa=4")
    expect(pathQrMesa(7, { numero: 4, salonId: 3 }, true)).toBe("/menu/7?mesa=4&salon=3")
  })
})
