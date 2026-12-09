import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { mockPrismaClient } from "../setup"

const mockFetch = vi.fn()
vi.stubGlobal("fetch", mockFetch)

vi.mock("@/lib/integrations/credentials", () => ({
  obtenerCredencialesIntegracion: vi.fn(),
  guardarCredencialesIntegracion: vi.fn(),
}))
vi.mock("@/lib/integrations/oauth/mercadolibre-oauth", () => ({ refreshMLToken: vi.fn() }))

const ventasMock = vi.hoisted(() => ({ crearPedidoVenta: vi.fn() }))
vi.mock("@/lib/ventas/ventas-service", () => ({
  VentasService: class {
    crearPedidoVenta = ventasMock.crearPedidoVenta
  },
}))

import { obtenerCredencialesIntegracion, guardarCredencialesIntegracion } from "@/lib/integrations/credentials"
import { refreshMLToken } from "@/lib/integrations/oauth/mercadolibre-oauth"
import { mlFetch, MercadoLibreApiError } from "@/lib/mercadolibre/mercadolibre-api"
import { tnFetch, TiendaNubeApiError } from "@/lib/tiendanube/tiendanube-api"
import { sincronizarStock, recibirPedidoML, importarPedidosML } from "@/lib/mercadolibre/mercadolibre-service"
import { sincronizarStockTN, recibirPedidoTN, importarPedidosTN } from "@/lib/tiendanube/tiendanube-service"
import { isTransientIntegrationError, singleFlight } from "@/lib/integrations/http-resilience"

const obtener = vi.mocked(obtenerCredencialesIntegracion)
const guardar = vi.mocked(guardarCredencialesIntegracion)
const refresh = vi.mocked(refreshMLToken)

function res(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
  return {
    ok: status < 400,
    status,
    statusText: String(status),
    headers: new Headers(headers),
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  }
}

/** Corre una promesa con timers falsos (los backoff se saltean) y devuelve {value}|{error}. */
async function run<T>(p: Promise<T>): Promise<{ value?: T; error?: any }> {
  const settled = p.then(
    (value) => ({ value }),
    (error) => ({ error }),
  )
  await vi.runAllTimersAsync()
  return settled
}

const MLCREDS = (extra: Record<string, unknown> = {}) => ({
  row: { tokenExpiresAt: new Date(Date.now() + 3_600_000), ...extra } as never,
  credenciales: { accessToken: "tok-old", refreshToken: "ref-old", sellerId: "99" },
})
const NEWTOKEN = { access_token: "tok-new", refresh_token: "ref-new", expires_in: 21600, user_id: 99 }

beforeEach(() => {
  vi.clearAllMocks()
  mockFetch.mockReset()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

describe("Mercado Libre — tokens", () => {
  it("token vencido según tokenExpiresAt: refresca una vez, persiste y usa el nuevo", async () => {
    obtener.mockResolvedValue(MLCREDS({ tokenExpiresAt: new Date(Date.now() - 1000) }))
    refresh.mockResolvedValue(NEWTOKEN)
    mockFetch.mockResolvedValueOnce(res(200, { ok: 1 }))
    const r = await run(mlFetch(1, "/x"))
    expect(r.value).toEqual({ ok: 1 })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(guardar).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe("Bearer tok-new")
  })

  it("401 con tokenExpiresAt vigente (revocado/expirado antes de tiempo): refresca y reintenta UNA vez", async () => {
    obtener.mockResolvedValue(MLCREDS())
    refresh.mockResolvedValue(NEWTOKEN)
    mockFetch.mockResolvedValueOnce(res(401, "expired")).mockResolvedValueOnce(res(200, { ok: 2 }))
    const r = await run(mlFetch(1, "/x"))
    expect(r.value).toEqual({ ok: 2 })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(mockFetch.mock.calls[1][1].headers.Authorization).toBe("Bearer tok-new")
  })

  it("si tras refrescar sigue el 401 corta (sin loop): 2 requests y MercadoLibreApiError 401", async () => {
    obtener.mockResolvedValue(MLCREDS())
    refresh.mockResolvedValue(NEWTOKEN)
    mockFetch.mockResolvedValue(res(401, "invalid"))
    const r = await run(mlFetch(1, "/x"))
    expect(r.error).toBeInstanceOf(MercadoLibreApiError)
    expect(r.error.status).toBe(401)
    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it("401 sin refreshToken: no hay cómo renovar, falla sin reintentar", async () => {
    obtener.mockResolvedValue({ row: null, credenciales: { accessToken: "tok-old", sellerId: "99" } })
    mockFetch.mockResolvedValue(res(401, "expired"))
    const r = await run(mlFetch(1, "/x"))
    expect(r.error.status).toBe(401)
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(refresh).not.toHaveBeenCalled()
  })

  it("si otro request ya rotó el token, el 401 reintenta con el token nuevo sin refrescar de nuevo (refresh_token es de un solo uso)", async () => {
    obtener
      .mockResolvedValueOnce(MLCREDS()) // ensureAccessToken
      .mockResolvedValueOnce({ row: null, credenciales: { accessToken: "tok-rotado", refreshToken: "ref-rotado", sellerId: "99" } })
    mockFetch.mockResolvedValueOnce(res(401, "expired")).mockResolvedValueOnce(res(200, { ok: 3 }))
    const r = await run(mlFetch(1, "/x"))
    expect(r.value).toEqual({ ok: 3 })
    expect(refresh).not.toHaveBeenCalled()
    expect(mockFetch.mock.calls[1][1].headers.Authorization).toBe("Bearer tok-rotado")
  })

  it("dos requests concurrentes con token vencido comparten un único refresh", async () => {
    obtener.mockResolvedValue(MLCREDS({ tokenExpiresAt: new Date(Date.now() - 1000) }))
    let release!: () => void
    refresh.mockImplementation(() => new Promise((ok) => (release = () => ok(NEWTOKEN))))
    mockFetch.mockResolvedValue(res(200, {}))
    const a = run(mlFetch(1, "/a"))
    const b = run(mlFetch(1, "/b"))
    await vi.advanceTimersByTimeAsync(0)
    release()
    await Promise.all([a, b])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it("si el refresh falla (refresh_token inválido) el error se propaga y no se hace ninguna llamada a la API", async () => {
    obtener.mockResolvedValue(MLCREDS({ tokenExpiresAt: new Date(Date.now() - 1000) }))
    refresh.mockRejectedValue(new Error("Error refresh Mercado Libre: invalid_grant"))
    const r = await run(mlFetch(1, "/x"))
    expect(r.error.message).toContain("invalid_grant")
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("Mercado Libre / Tienda Nube — timeouts y reintentos acotados", () => {
  beforeEach(() => {
    obtener.mockResolvedValue(MLCREDS())
  })

  it("ML GET: timeout dos veces y OK a la tercera (3 requests, acotado)", async () => {
    mockFetch.mockRejectedValueOnce(new Error("The operation was aborted due to timeout")).mockRejectedValueOnce(new Error("ETIMEDOUT")).mockResolvedValueOnce(res(200, { ok: 1 }))
    const r = await run(mlFetch(1, "/x"))
    expect(r.value).toEqual({ ok: 1 })
    expect(mockFetch).toHaveBeenCalledTimes(3)
  })

  it("ML GET: si el timeout persiste, falla tras 3 intentos (no loopea)", async () => {
    mockFetch.mockRejectedValue(new Error("ETIMEDOUT"))
    const r = await run(mlFetch(1, "/x"))
    expect(r.error.message).toContain("ETIMEDOUT")
    expect(mockFetch).toHaveBeenCalledTimes(3)
  })

  it("cada request lleva un AbortSignal de timeout", async () => {
    mockFetch.mockResolvedValue(res(200, {}))
    await run(mlFetch(1, "/x"))
    expect(mockFetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })

  it("ML: 503 en GET se reintenta; 404/400 no", async () => {
    mockFetch.mockResolvedValueOnce(res(503, "down")).mockResolvedValueOnce(res(200, { ok: 1 }))
    expect((await run(mlFetch(1, "/x"))).value).toEqual({ ok: 1 })
    expect(mockFetch).toHaveBeenCalledTimes(2)
    mockFetch.mockReset()
    mockFetch.mockResolvedValue(res(404, "nf"))
    const r = await run(mlFetch(1, "/y"))
    expect(r.error.status).toBe(404)
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("ML PUT (stock absoluto, idempotente) se reintenta ante timeout; POST (alta de publicación) NO, para no duplicar", async () => {
    mockFetch.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(res(200, {}))
    await run(mlFetch(1, "/items/MLA1", { method: "PUT", body: "{}" }))
    expect(mockFetch).toHaveBeenCalledTimes(2)

    mockFetch.mockReset()
    mockFetch.mockRejectedValue(new Error("timeout"))
    const r = await run(mlFetch(1, "/items", { method: "POST", body: "{}" }))
    expect(r.error).toBeDefined()
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("POST con 503 no se reintenta, pero con 429 sí (el server no lo procesó)", async () => {
    mockFetch.mockResolvedValue(res(503, "x"))
    await run(mlFetch(1, "/items", { method: "POST", body: "{}" }))
    expect(mockFetch).toHaveBeenCalledTimes(1)
    mockFetch.mockReset()
    mockFetch.mockResolvedValueOnce(res(429, "slow")).mockResolvedValueOnce(res(200, {}))
    const r = await run(mlFetch(1, "/items", { method: "POST", body: "{}" }))
    expect(r.error).toBeUndefined()
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it("TN: 429 con Retry-After se reintenta y termina OK", async () => {
    obtener.mockResolvedValue({ row: null, credenciales: { accessToken: "tn", storeId: "55" } })
    mockFetch.mockResolvedValueOnce(res(429, "rate", { "retry-after": "1" })).mockResolvedValueOnce(res(200, [{ id: 1 }]))
    const r = await run(tnFetch<unknown[]>(1, "/orders"))
    expect(r.value).toEqual([{ id: 1 }])
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it("TN: timeouts persistentes → falla acotada; 401 no se reintenta (TN no tiene refresh)", async () => {
    obtener.mockResolvedValue({ row: null, credenciales: { accessToken: "tn", storeId: "55" } })
    mockFetch.mockRejectedValue(new Error("ETIMEDOUT"))
    expect((await run(tnFetch(1, "/orders"))).error).toBeDefined()
    expect(mockFetch).toHaveBeenCalledTimes(3)
    mockFetch.mockReset()
    mockFetch.mockResolvedValue(res(401, "bad token"))
    const r = await run(tnFetch(1, "/orders"))
    expect(r.error).toBeInstanceOf(TiendaNubeApiError)
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("clasificación de errores transitorios vs permanentes", () => {
    expect(isTransientIntegrationError(new Error("ETIMEDOUT"))).toBe(true)
    expect(isTransientIntegrationError(new MercadoLibreApiError("x", 503))).toBe(true)
    expect(isTransientIntegrationError(new MercadoLibreApiError("x", 429))).toBe(true)
    expect(isTransientIntegrationError(new MercadoLibreApiError("x", 401))).toBe(false)
    expect(isTransientIntegrationError(new TiendaNubeApiError("x", 404))).toBe(false)
  })

  it("singleFlight colapsa llamadas concurrentes y libera la clave al terminar", async () => {
    const fn = vi.fn(async () => 1)
    await Promise.all([singleFlight("k", fn), singleFlight("k", fn)])
    expect(fn).toHaveBeenCalledTimes(1)
    await singleFlight("k", fn)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})

// ───────────────── sync de stock / pedidos sin duplicados ─────────────────

let pedidos: Array<{ id: number; empresaId: number; observaciones: string }>

function setupPedidos() {
  pedidos = [{ id: 1, empresaId: 1, observaciones: "ML-ORDER:1234 | otro" }, { id: 2, empresaId: 1, observaciones: "TN-ORDER:1000 | otro" }]
  mockPrismaClient.pedidoVenta.findFirst.mockImplementation(async ({ where }: any) =>
    pedidos.find((p) => p.empresaId === where.empresaId && p.observaciones.includes(where.observaciones.contains)) ?? null,
  )
  mockPrismaClient.cliente.findFirst.mockResolvedValue({ id: 10 })
  mockPrismaClient.producto.findFirst.mockResolvedValue({ id: 3 })
  ventasMock.crearPedidoVenta.mockImplementation(async (input: any) => {
    await Promise.resolve()
    const row = { id: pedidos.length + 1, empresaId: input.empresaId, observaciones: input.observaciones }
    pedidos.push(row)
    return { id: row.id, numero: `PV-${row.id}` }
  })
}

describe("Mercado Libre — pedidos y stock", () => {
  beforeEach(() => {
    setupPedidos()
    obtener.mockResolvedValue(MLCREDS())
  })

  const pedido = (orderId: string) => ({ orderId, buyerId: 5, buyerNickname: "juan", total: 200, items: [{ sku: "A1", qty: 2, unitPrice: 100 }] })

  it("el mismo pedido recibido dos veces (webhook repetido) crea un solo PedidoVenta", async () => {
    const r1 = await recibirPedidoML(1, pedido("5551"))
    const r2 = await recibirPedidoML(1, pedido("5551"))
    expect(r1).toMatchObject({ ok: true, pedidoVentaId: expect.any(Number) })
    expect(r2).toMatchObject({ ok: true, duplicado: true })
    expect(ventasMock.crearPedidoVenta).toHaveBeenCalledTimes(1)
  })

  it("dos webhooks simultáneos del mismo pedido comparten una sola importación", async () => {
    await Promise.all([recibirPedidoML(1, pedido("5552")), recibirPedidoML(1, pedido("5552"))])
    expect(ventasMock.crearPedidoVenta).toHaveBeenCalledTimes(1)
  })

  it("un pedido cuyo id es prefijo de otro ya importado (123 vs 1234) NO se toma como duplicado", async () => {
    const r = await recibirPedidoML(1, pedido("123"))
    expect(r.duplicado).toBeUndefined()
    expect(ventasMock.crearPedidoVenta).toHaveBeenCalledTimes(1)
  })

  it("importarPedidosML dos veces con las mismas órdenes: la segunda no importa nada", async () => {
    const order = (id: number) => ({ id, status: "paid", total_amount: 100, buyer: { id: 5, nickname: "juan" }, date_created: "2026-08-01", order_items: [{ item: { id: "MLA1", title: "X", seller_custom_field: "A1" }, quantity: 1, unit_price: 100 }] })
    mockFetch.mockImplementation(async () => res(200, { results: [order(7001), order(7002)], paging: { total: 2, offset: 0, limit: 50 } }))
    const r1 = await run(importarPedidosML(1))
    const r2 = await run(importarPedidosML(1))
    expect(r1.value).toMatchObject({ importados: 2 })
    expect(r2.value).toMatchObject({ importados: 0, omitidos: 2 })
    expect(ventasMock.crearPedidoVenta).toHaveBeenCalledTimes(2)
  })

  it("sincronizarStock envía stock absoluto (no delta): repetirlo da el mismo PUT, nunca negativo, respeta buffer", async () => {
    mockPrismaClient.producto.findMany.mockResolvedValue([
      { id: 1, codigo: "A1", stock: 10.7, reglaStockCanals: [{ bufferReserva: 3 }] },
      { id: 2, codigo: "B2", stock: 1, reglaStockCanals: [{ bufferReserva: 5 }] },
    ])
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes("/items/search")) return res(200, { results: ["MLA1", "MLA2"], paging: { total: 2, offset: 0, limit: 50 } })
      if (url.endsWith("/items/MLA1") && !String(url).includes("PUT")) return res(200, { id: "MLA1", title: "a", price: 1, available_quantity: 1, status: "active", seller_custom_field: "A1" })
      return res(200, { id: "MLA2", title: "b", price: 1, available_quantity: 1, status: "active", seller_custom_field: "B2" })
    })
    const puts = () => mockFetch.mock.calls.filter((c) => c[1]?.method === "PUT").map((c) => JSON.parse(c[1].body).available_quantity)
    expect((await run(sincronizarStock(1))).value).toMatchObject({ ok: true, sincronizados: 2 })
    const first = puts()
    mockFetch.mockClear()
    await run(sincronizarStock(1))
    expect(first.sort()).toEqual([0, 7])
    expect(puts().sort()).toEqual(first.sort())
  })

  it("sincronizarStock: un PUT que falla por timeout se reintenta y no corta el resto", async () => {
    mockPrismaClient.producto.findMany.mockResolvedValue([{ id: 1, codigo: "A1", stock: 5, reglaStockCanals: [] }])
    let putCalls = 0
    mockFetch.mockImplementation(async (url: string, init: any) => {
      if (url.includes("/items/search")) return res(200, { results: ["MLA1"], paging: { total: 1, offset: 0, limit: 50 } })
      if (init?.method === "PUT") {
        putCalls++
        if (putCalls === 1) throw new Error("ETIMEDOUT")
        return res(200, {})
      }
      return res(200, { id: "MLA1", title: "a", price: 1, available_quantity: 1, status: "active", seller_custom_field: "A1" })
    })
    const r = await run(sincronizarStock(1))
    expect(r.value).toMatchObject({ ok: true, sincronizados: 1 })
    expect(putCalls).toBe(2)
  })
})

describe("Tienda Nube — pedidos y stock", () => {
  beforeEach(() => {
    setupPedidos()
    obtener.mockResolvedValue({ row: null, credenciales: { accessToken: "tn", storeId: "55" } })
  })

  const order = (id: number) => ({ id, number: id, status: "open", total: "200", customer: { name: "Ana", email: "a@b.c" }, created_at: "2026-08-01", products: [{ product_id: 1, variant_id: 2, name: "X", quantity: 2, price: "100", sku: "A1" }] })

  it("el mismo pedido por webhook repetido crea un solo PedidoVenta", async () => {
    const r1 = await recibirPedidoTN(1, order(9001) as never)
    const r2 = await recibirPedidoTN(1, order(9001) as never)
    expect(r1).toMatchObject({ ok: true, pedidoVentaId: expect.any(Number) })
    expect(r2).toMatchObject({ duplicado: true })
    expect(ventasMock.crearPedidoVenta).toHaveBeenCalledTimes(1)
  })

  it("webhooks simultáneos del mismo pedido: una sola importación", async () => {
    await Promise.all([recibirPedidoTN(1, order(9002) as never), recibirPedidoTN(1, order(9002) as never)])
    expect(ventasMock.crearPedidoVenta).toHaveBeenCalledTimes(1)
  })

  it("id prefijo de otro ya importado (100 vs 1000) no se toma como duplicado", async () => {
    const r = await recibirPedidoTN(1, order(100) as never)
    expect((r as { duplicado?: boolean }).duplicado).toBeUndefined()
    expect(ventasMock.crearPedidoVenta).toHaveBeenCalledTimes(1)
  })

  it("importarPedidosTN dos veces: la segunda no duplica", async () => {
    mockFetch.mockImplementation(async () => res(200, [order(9101), order(9102)]))
    const r1 = await run(importarPedidosTN(1))
    const r2 = await run(importarPedidosTN(1))
    expect(r1.value).toMatchObject({ importados: 2 })
    expect(r2.value).toMatchObject({ importados: 0 })
    expect(ventasMock.crearPedidoVenta).toHaveBeenCalledTimes(2)
  })

  it("importarPedidosTN omite cancelados", async () => {
    mockFetch.mockImplementation(async () => res(200, [{ ...order(9201), status: "cancelled" }]))
    expect((await run(importarPedidosTN(1))).value).toMatchObject({ importados: 0 })
  })

  it("sincronizarStockTN envía stock absoluto y es repetible (mismo PATCH), con buffer y sin negativos", async () => {
    mockPrismaClient.producto.findMany.mockResolvedValue([
      { id: 1, codigo: "A1", stock: 10, reglaStockCanals: [{ bufferReserva: 4 }] },
      { id: 2, codigo: "B2", stock: 2, reglaStockCanals: [{ bufferReserva: 9 }] },
    ])
    const tnProd = (id: number, sku: string) => ({ id, name: { es: sku }, published: true, variants: [{ id: id * 10, sku, stock: 1, price: "1" }] })
    mockFetch.mockImplementation(async (url: string, init: any) => {
      if (init?.method === "PATCH") return res(200, {})
      if (url.includes("/products?")) return res(200, [tnProd(1, "A1"), tnProd(2, "B2")])
      if (url.endsWith("/products/1")) return res(200, tnProd(1, "A1"))
      return res(200, tnProd(2, "B2"))
    })
    const patches = () => mockFetch.mock.calls.filter((c) => c[1]?.method === "PATCH").map((c) => JSON.parse(c[1].body).stock)
    expect((await run(sincronizarStockTN(1))).value).toMatchObject({ ok: true, sincronizados: 2 })
    const first = patches()
    mockFetch.mockClear()
    await run(sincronizarStockTN(1))
    expect(first.sort()).toEqual([0, 6])
    expect(patches().sort()).toEqual(first.sort())
  })
})