import { describe, it, expect, vi, beforeEach } from "vitest"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/auth/webhook-guard", () => ({
  validarWebhookMercadoLibre: vi.fn(() => true),
  validarFirmaWebhook: vi.fn(() => true),
}))
vi.mock("@/lib/ops/platform-events", () => ({ recordPlatformEvent: vi.fn() }))
vi.mock("@/lib/mercadolibre/mercadolibre-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/mercadolibre/mercadolibre-api")>("@/lib/mercadolibre/mercadolibre-api")
  return { ...actual, mlFetch: vi.fn() }
})
vi.mock("@/lib/tiendanube/tiendanube-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/tiendanube/tiendanube-api")>("@/lib/tiendanube/tiendanube-api")
  return { ...actual, tnFetch: vi.fn() }
})
vi.mock("@/lib/mercadolibre/mercadolibre-service", () => ({ recibirPedidoML: vi.fn() }))
vi.mock("@/lib/tiendanube/tiendanube-service", () => ({ recibirPedidoTN: vi.fn() }))

import { POST as postML } from "@/app/api/webhooks/mercadolibre/[empresaId]/route"
import { POST as postTN } from "@/app/api/webhooks/tiendanube/[empresaId]/route"
import { mlFetch, MercadoLibreApiError } from "@/lib/mercadolibre/mercadolibre-api"
import { tnFetch, TiendaNubeApiError } from "@/lib/tiendanube/tiendanube-api"
import { recibirPedidoML } from "@/lib/mercadolibre/mercadolibre-service"
import { recibirPedidoTN } from "@/lib/tiendanube/tiendanube-service"

const params = { params: Promise.resolve({ empresaId: "1" }) }
const req = (body: unknown) => new Request("http://localhost/hook", { method: "POST", body: JSON.stringify(body) }) as never
const mlOrder = { buyer: { id: 1, nickname: "n" }, total_amount: 10, order_items: [] }

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mockPrismaClient.empresa.findFirst.mockResolvedValue({ id: 1 })
})

describe("webhook Mercado Libre: ack vs reintento", () => {
  const body = { topic: "orders_v2", resource: "/orders/123" }

  it("éxito → 200 con el resultado; repetirlo devuelve duplicado sin error", async () => {
    vi.mocked(mlFetch).mockResolvedValue(mlOrder)
    vi.mocked(recibirPedidoML).mockResolvedValueOnce({ ok: true, orderId: "123", pedidoVentaId: 1 } as never).mockResolvedValueOnce({ ok: true, orderId: "123", duplicado: true } as never)
    const r1 = await postML(req(body), params)
    const r2 = await postML(req(body), params)
    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    expect((await r2.json()).duplicado).toBe(true)
  })

  it("timeout / 5xx al consultar la orden → 502 para que ML reintente (antes se perdía el pedido con 200)", async () => {
    vi.mocked(mlFetch).mockRejectedValue(new Error("ETIMEDOUT"))
    expect((await postML(req(body), params)).status).toBe(502)
    vi.mocked(mlFetch).mockRejectedValue(new MercadoLibreApiError("down", 503))
    expect((await postML(req(body), params)).status).toBe(502)
  })

  it("error permanente (404 / 401 token revocado) → 200 para no entrar en loop de reintentos", async () => {
    vi.mocked(mlFetch).mockRejectedValue(new MercadoLibreApiError("nf", 404))
    expect((await postML(req(body), params)).status).toBe(200)
    vi.mocked(mlFetch).mockRejectedValue(new MercadoLibreApiError("revoked", 401))
    expect((await postML(req(body), params)).status).toBe(200)
  })

  it("falla de DB al crear el pedido → 502 (reintento seguro porque es idempotente)", async () => {
    vi.mocked(mlFetch).mockResolvedValue(mlOrder)
    vi.mocked(recibirPedidoML).mockRejectedValue(new Error("db down"))
    expect((await postML(req(body), params)).status).toBe(502)
  })

  it("topics no relevantes se ignoran con 200", async () => {
    const r = await postML(req({ topic: "items", resource: "/items/1" }), params)
    expect(r.status).toBe(200)
    expect(mlFetch).not.toHaveBeenCalled()
  })
})

describe("webhook Tienda Nube: ack vs reintento", () => {
  const body = { event: "order/paid", id: 77, store_id: 1 }

  it("éxito y repetición", async () => {
    vi.mocked(tnFetch).mockResolvedValue({ id: 77 } as never)
    vi.mocked(recibirPedidoTN).mockResolvedValueOnce({ ok: true, orderId: 77, pedidoVentaId: 1 } as never).mockResolvedValueOnce({ ok: true, orderId: 77, duplicado: true } as never)
    expect((await postTN(req(body), params)).status).toBe(200)
    const r2 = await postTN(req(body), params)
    expect(r2.status).toBe(200)
    expect((await r2.json()).duplicado).toBe(true)
  })

  it("timeout / 5xx → 502 para que TN reintente", async () => {
    vi.mocked(tnFetch).mockRejectedValue(new Error("ETIMEDOUT"))
    expect((await postTN(req(body), params)).status).toBe(502)
    vi.mocked(tnFetch).mockRejectedValue(new TiendaNubeApiError("down", 503))
    expect((await postTN(req(body), params)).status).toBe(502)
  })

  it("4xx permanente (pedido inexistente, token inválido) → 200", async () => {
    vi.mocked(tnFetch).mockRejectedValue(new TiendaNubeApiError("nf", 404))
    expect((await postTN(req(body), params)).status).toBe(200)
    vi.mocked(tnFetch).mockRejectedValue(new TiendaNubeApiError("no config", 401))
    expect((await postTN(req(body), params)).status).toBe(200)
  })

  it("eventos no relevantes se ignoran", async () => {
    const r = await postTN(req({ event: "product/updated", id: 1 }), params)
    expect((await r.json()).ignored).toBe("product/updated")
    expect(tnFetch).not.toHaveBeenCalled()
  })
})