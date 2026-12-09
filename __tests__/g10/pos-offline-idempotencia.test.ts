import { describe, it, expect, vi, beforeEach } from "vitest"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(async () => ({ ok: true, auth: { empresaId: 1 } })),
}))
vi.mock("@/lib/events/emit-domain-event", () => ({ emitFacturaEmitidaLegacy: vi.fn() }))

const idb = vi.hoisted(() => ({ store: new Map<string, unknown>() }))
vi.mock("idb-keyval", () => ({
  get: async (k: string) => idb.store.get(k),
  set: async (k: string, v: unknown) => void idb.store.set(k, v),
  del: async (k: string) => void idb.store.delete(k),
  keys: async () => [...idb.store.keys()],
}))

import { POST } from "@/app/api/pos/sync/route"
import { emitFacturaEmitidaLegacy } from "@/lib/events/emit-domain-event"
import {
  enqueueOfflineVenta,
  listOfflineVentas,
  removeOfflineVenta,
  migrateLegacyLocalStorageQueue,
  LEGACY_LS_QUEUE_KEY,
} from "@/lib/pos/offline-queue"

// ───────── DB en memoria con rollback de $transaction ─────────
let facturas: any[]
let movStock: any[]
let movCaja: any[]
let stock: number
let seq: number

function setupDb() {
  facturas = []
  movStock = []
  movCaja = []
  stock = 10
  seq = 0
  mockPrismaClient.caja.findFirst.mockResolvedValue({ id: 1 })
  mockPrismaClient.cliente.findFirst.mockImplementation(async ({ where }: any) => {
    if (where.nombre) return { id: 9 } // Consumidor Final
    if (where.id === 5 && where.empresaId === 1) return { id: 5 }
    return null // cliente de otra empresa / inexistente
  })
  mockPrismaClient.factura.findFirst.mockImplementation(async ({ where }: any) => {
    if (where.OR) {
      const needles = where.OR.map((c: any) => c.observaciones.contains as string)
      return facturas.find((f) => f.empresaId === where.empresaId && needles.some((n: string) => f.observaciones?.includes(n))) ?? null
    }
    const ult = facturas.filter((f) => f.estado === "ticket").sort((a, b) => b.numero - a.numero)[0]
    return ult ?? null
  })
  mockPrismaClient.factura.create.mockImplementation(async ({ data }: any) => {
    const row = { id: ++seq, ...data }
    facturas.push(row)
    return row
  })
  mockPrismaClient.producto.findFirst.mockImplementation(async () => ({ stock }))
  mockPrismaClient.producto.update.mockImplementation(async ({ data }: any) => {
    stock = data.stock
    return {}
  })
  mockPrismaClient.movimientoStock.create.mockImplementation(async ({ data }: any) => void movStock.push(data))
  mockPrismaClient.movimientoCaja.create.mockImplementation(async ({ data }: any) => void movCaja.push(data))
  mockPrismaClient.$transaction.mockImplementation(async (fn: any) => {
    const snap = [facturas.length, movStock.length, movCaja.length, stock] as const
    try {
      return await fn(mockPrismaClient)
    } catch (e) {
      facturas.length = snap[0]
      movStock.length = snap[1]
      movCaja.length = snap[2]
      stock = snap[3]
      throw e
    }
  })
}

const venta = (idLocal: string, over: Record<string, unknown> = {}) => ({
  idLocal,
  lineas: [{ productoId: 3, descripcion: "Coca", cantidad: 2, precioUnitario: 100 }],
  pagos: [{ medio: "efectivo", monto: 200 }],
  ...over,
})

const sync = async (...ventas: unknown[]) => {
  const res = await POST(new Request("http://localhost/api/pos/sync", { method: "POST", body: JSON.stringify({ pedidosOffline: ventas }) }) as never)
  return res.json() as Promise<{ resultados: Array<{ idLocal: string; success: boolean; serverId?: number; duplicado?: boolean; error?: string }> }>
}

beforeEach(() => {
  vi.clearAllMocks()
  idb.store.clear()
  setupDb()
})

describe("POST /api/pos/sync — idempotencia por idLocal", () => {
  it("camino feliz: una venta crea un ticket, descuenta stock una vez y registra caja", async () => {
    const r = await sync(venta("A1"))
    expect(r.resultados[0]).toMatchObject({ idLocal: "A1", success: true })
    expect(facturas).toHaveLength(1)
    expect(stock).toBe(8)
    expect(movStock).toHaveLength(1)
    expect(movCaja).toHaveLength(1)
    expect(emitFacturaEmitidaLegacy).toHaveBeenCalledTimes(1)
  })

  it("la misma venta sincronizada dos veces (respuesta perdida/timeout) no duplica factura, stock ni caja", async () => {
    const r1 = await sync(venta("A1"))
    const r2 = await sync(venta("A1")) // el cliente no recibió la respuesta y reintenta
    expect(r2.resultados[0]).toMatchObject({ success: true, duplicado: true, serverId: r1.resultados[0].serverId })
    expect(facturas).toHaveLength(1)
    expect(stock).toBe(8)
    expect(movStock).toHaveLength(1)
    expect(movCaja).toHaveLength(1)
    expect(emitFacturaEmitidaLegacy).toHaveBeenCalledTimes(1)
  })

  it("el mismo idLocal repetido dentro de un mismo batch se procesa una sola vez", async () => {
    const r = await sync(venta("A1"), venta("A1"))
    expect(r.resultados.map((x) => x.success)).toEqual([true, true])
    expect(facturas).toHaveLength(1)
    expect(stock).toBe(8)
  })

  it("con observaciones propias igual se deduplica (la marca va aparte del texto del usuario)", async () => {
    await sync(venta("B1", { observaciones: "Mesa 4" }))
    await sync(venta("B1", { observaciones: "Mesa 4" }))
    expect(facturas).toHaveLength(1)
    expect(facturas[0].observaciones).toContain("Mesa 4")
  })

  it("filas ya sincronizadas con el formato viejo (Sincronizado offline (id)) también cuentan como duplicado", async () => {
    facturas.push({ id: 99, empresaId: 1, estado: "ticket", numero: 1, observaciones: "Sincronizado offline (OLD1)" })
    const r = await sync(venta("OLD1"))
    expect(r.resultados[0]).toMatchObject({ success: true, duplicado: true, serverId: 99 })
    expect(facturas).toHaveLength(1)
  })

  it("ventas distintas generan números correlativos sin saltos", async () => {
    await sync(venta("X1"), venta("X2"), venta("X3"))
    expect(facturas.map((f) => f.numero)).toEqual([1, 2, 3])
  })

  it("si la transacción falla a mitad, hace rollback y el reintento crea exactamente una venta", async () => {
    mockPrismaClient.movimientoCaja.create.mockRejectedValueOnce(new Error("deadlock"))
    const r1 = await sync(venta("R1"))
    expect(r1.resultados[0].success).toBe(false)
    expect(facturas).toHaveLength(0)
    expect(stock).toBe(10)
    const r2 = await sync(venta("R1"))
    expect(r2.resultados[0]).toMatchObject({ success: true })
    expect(r2.resultados[0].duplicado).toBeUndefined()
    expect(facturas).toHaveLength(1)
    expect(stock).toBe(8)
  })

  it("clienteId de otra empresa no genera ticket (cross-tenant)", async () => {
    const r = await sync(venta("T1", { clienteId: 77 }))
    expect(r.resultados[0]).toMatchObject({ success: false, error: "Cliente no encontrado" })
    expect(facturas).toHaveLength(0)
    expect(stock).toBe(10)
  })

  it("clienteId propio sí se acepta", async () => {
    const r = await sync(venta("T2", { clienteId: 5 }))
    expect(r.resultados[0].success).toBe(true)
    expect(facturas[0].clienteId).toBe(5)
  })
})

describe("cola offline del POS (IndexedDB)", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {})
    const ls = new Map<string, string>()
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => ls.get(k) ?? null,
      setItem: (k: string, v: string) => void ls.set(k, v),
      removeItem: (k: string) => void ls.delete(k),
    })
  })

  const base = { lineas: [{ descripcion: "x", cantidad: 1, precioUnitario: 10 }], pagos: [{ medio: "efectivo", monto: 10 }], tipoFactura: "ticket" as const }

  it("encolar dos veces el mismo idLocal deja una sola entrada", async () => {
    await enqueueOfflineVenta({ ...base, idLocal: "Q1" })
    await enqueueOfflineVenta({ ...base, idLocal: "Q1" })
    expect(await listOfflineVentas()).toHaveLength(1)
  })

  it("siempre se encola como ticket (sin CAE offline) y asigna idLocal único", async () => {
    const a = await enqueueOfflineVenta({ ...base, tipoFactura: "ticket" })
    const b = await enqueueOfflineVenta({ ...base })
    expect(a.idLocal).not.toBe(b.idLocal)
    expect(a.tipoFactura).toBe("ticket")
  })

  it("solo se quita de la cola lo que el servidor confirmó; el resto queda para el próximo intento", async () => {
    await enqueueOfflineVenta({ ...base, idLocal: "Q1" })
    await enqueueOfflineVenta({ ...base, idLocal: "Q2" })
    const pendientes = await listOfflineVentas()
    const r = await sync(...pendientes.map((p) => venta(p.idLocal, { clienteId: p.idLocal === "Q2" ? 77 : undefined })))
    for (const x of r.resultados) if (x.success) await removeOfflineVenta(x.idLocal)
    expect((await listOfflineVentas()).map((v) => v.idLocal)).toEqual(["Q2"])
  })

  it("migrar la cola legacy es idempotente y no duplica ventas ya migradas", async () => {
    localStorage.setItem(LEGACY_LS_QUEUE_KEY, JSON.stringify([{ idLocal: "L1", lineas: [], pagos: [] }]))
    expect(await migrateLegacyLocalStorageQueue()).toBe(1)
    expect(await migrateLegacyLocalStorageQueue()).toBe(0)
    localStorage.setItem(LEGACY_LS_QUEUE_KEY, JSON.stringify([{ idLocal: "L1", lineas: [], pagos: [] }]))
    await migrateLegacyLocalStorageQueue()
    expect(await listOfflineVentas()).toHaveLength(1)
  })

  it("flujo completo con respuesta perdida: reintento de toda la cola no duplica ventas", async () => {
    await enqueueOfflineVenta({ ...base, idLocal: "F1" })
    await enqueueOfflineVenta({ ...base, idLocal: "F2" })
    const cola = await listOfflineVentas()
    await sync(...cola.map((p) => venta(p.idLocal))) // servidor procesó, pero el cliente nunca borró (timeout)
    await sync(...(await listOfflineVentas()).map((p) => venta(p.idLocal))) // reintento
    expect(facturas).toHaveLength(2)
    expect(stock).toBe(6)
  })
})