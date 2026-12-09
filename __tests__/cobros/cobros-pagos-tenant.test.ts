/**
 * Cobros y pagos — aislamiento multi-tenant de `cobrosService.registrarCobro` / `pagosService.registrarPago`
 * y de todos sus callers. Prisma en memoria (fake-agro-db); servicios y rutas reales.
 * Empresa A (1) intenta operar sobre CxC / CxP / clientes / proveedores de la empresa B (2).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

vi.mock("@/lib/prisma", async () => {
  const { fakeAgroDb } = await import("../agro/helpers/fake-agro-db")
  return { prisma: fakeAgroDb.client, default: fakeAgroDb.client }
})
vi.mock("@/lib/events/event-bus", () => ({ eventBus: { emit: vi.fn(async () => undefined), on: vi.fn() } }))
vi.mock("@/lib/contabilidad/periodo-fiscal-service", () => ({
  periodoFiscalService: { validarPeriodoAbierto: vi.fn(async () => undefined) },
}))
vi.mock("@/lib/contabilidad/medio-pago-cuentas", () => ({
  resolveCuentaCobro: vi.fn(async () => "1.1 Caja"),
  resolveCuentaPago: vi.fn(async () => "1.1 Caja"),
}))
vi.mock("@/lib/contabilidad/movimiento-builder", () => ({ buildMovimientosConCentro: vi.fn(async () => []) }))
vi.mock("@/lib/impuestos/retencion-calculo-service", () => ({
  calcularRetencionesCobroSufridas: vi.fn(async () => ({ aplicadas: false, retencionIVA: 0, retencionGanancias: 0, retencionIIBB: 0, detalle: [] })),
  calcularRetencionesPago: vi.fn(async () => ({ aplicadas: false, retencionIVA: 0, retencionGanancias: 0, retencionIIBB: 0, detalle: [] })),
}))
vi.mock("@/lib/config/parametro-service", async (orig) => ({
  ...(await orig<typeof import("@/lib/config/parametro-service")>()),
  getCuentaLabel: vi.fn(async (_e: number, _t: string, _c: string, cod: string, nom: string) => `${cod} ${nom}`),
}))
const mockAuth = vi.hoisted(() => vi.fn())
vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: mockAuth,
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ empresaId, ...extra }),
}))
vi.mock("@/lib/inmobiliaria/inmobiliaria-access", () => ({ tieneAccesoInmobiliaria: vi.fn(async () => true) }))
vi.mock("@/lib/mercadopago/deudor-pago-link", () => ({ resolverLinkPagoDeudor: vi.fn(async () => null) }))
vi.mock("@/lib/niche/niche-whatsapp", () => ({ encolarWhatsAppNiche: vi.fn(async () => true) }))

import { fakeAgroDb as db } from "../agro/helpers/fake-agro-db"
import { CobrosService } from "@/lib/cobros/cobros-service"
import { PagosService } from "@/lib/pagos/pagos-service"
import { TenantViolationError } from "@/lib/auth/tenant-validate"
import { POST as postCobros } from "@/app/api/cuentas-cobrar/cobros/route"
import { POST as postCobrarCliente } from "@/app/api/cuentas-cobrar/cobrar/route"
import { POST as postPagosCP } from "@/app/api/cuentas-pagar/pagos/route"
import { POST as postPagos } from "@/app/api/pagos/route"
import { POST as postCobrarAlquiler } from "@/app/api/inmobiliaria/cobrar-alquiler/route"
import { aplicarPagoDeudorDesdeStripe } from "@/lib/stripe/aplicar-pago-stripe"
import { aplicarPagoDeudorDesdeMp } from "@/lib/mercadopago/aplicar-pago-deudor"

const A = 1
const B = 2
let cliA: any, cliA2: any, cliB: any, provA: any, provB: any, ccA: any, ccB: any, cpA: any, cpB: any

const recibos = () => db.rows("recibo")
const ordenes = () => db.rows("ordenPago")
const get = (model: any, id: number) => db.rows(model).find((r) => r.id === id)!

function login(empresaId: number, rol = "dueno") {
  mockAuth.mockResolvedValue({ ok: true, auth: { empresaId, userId: empresaId * 10, email: "u@x.com", rol } })
}
const post = (url: string, body: unknown) => new NextRequest(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body) })

beforeEach(() => {
  db.reset()
  vi.clearAllMocks()
  login(A)
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  cliA = db.seed("cliente", { empresaId: A, nombre: "Cliente A" })
  cliA2 = db.seed("cliente", { empresaId: A, nombre: "Cliente A2" })
  cliB = db.seed("cliente", { empresaId: B, nombre: "Cliente B" })
  provA = db.seed("proveedor", { empresaId: A, nombre: "Prov A", cuit: "30-1" })
  provB = db.seed("proveedor", { empresaId: B, nombre: "Prov B", cuit: "30-2" })
  ccA = db.seed("cuentaCobrar", { empresaId: A, clienteId: cliA.id, saldo: 1000, montoPagado: 0, estado: "pendiente", observaciones: "Alquiler 2026-12" })
  ccB = db.seed("cuentaCobrar", { empresaId: B, clienteId: cliB.id, saldo: 1000, montoPagado: 0, estado: "pendiente", observaciones: "Alquiler 2026-12" })
  cpA = db.seed("cuentaPagar", { empresaId: A, proveedorId: provA.id, saldo: 1000, montoPagado: 0, estado: "pendiente" })
  cpB = db.seed("cuentaPagar", { empresaId: B, proveedorId: provB.id, saldo: 1000, montoPagado: 0, estado: "pendiente" })
})

const cobro = (over: Record<string, unknown> = {}) =>
  new CobrosService().registrarCobro({ empresaId: A, clienteId: cliA.id, items: [{ cuentaCobrarId: ccA.id, monto: 400 }], medioPago: "efectivo", ...over } as any)
const pago = (over: Record<string, unknown> = {}) =>
  new PagosService().registrarPago({ empresaId: A, proveedorId: provA.id, items: [{ cuentaPagarId: cpA.id, monto: 400 }], medioPago: "transferencia", ...over } as any)

const ccBIntacta = () => {
  expect(get("cuentaCobrar", ccB.id)).toMatchObject({ saldo: 1000, montoPagado: 0, estado: "pendiente" })
  expect(recibos()).toHaveLength(0)
}
const cpBIntacta = () => {
  expect(get("cuentaPagar", cpB.id)).toMatchObject({ saldo: 1000, montoPagado: 0, estado: "pendiente" })
  expect(ordenes()).toHaveLength(0)
}

describe("cobrosService.registrarCobro", () => {
  it("camino feliz: recibo + saldo parcial; cobro del resto → pagada", async () => {
    const r = await cobro()
    expect(r).toMatchObject({ montoTotal: 400 })
    expect(get("cuentaCobrar", ccA.id)).toMatchObject({ saldo: 600, montoPagado: 400, estado: "parcial" })
    await cobro({ items: [{ cuentaCobrarId: ccA.id, monto: 600 }] })
    expect(get("cuentaCobrar", ccA.id)).toMatchObject({ saldo: 0, estado: "pagada" })
    expect(recibos()).toHaveLength(2)
  })

  it("A→B: CxC de otra empresa con cliente propio → TenantViolationError y B intacta (antes: la descontaba)", async () => {
    await expect(cobro({ items: [{ cuentaCobrarId: ccB.id, monto: 400 }] })).rejects.toBeInstanceOf(TenantViolationError)
    ccBIntacta()
  })

  it("A→B: cliente de otra empresa + CxC de esa empresa → 'Cliente no encontrado'", async () => {
    await expect(cobro({ clienteId: cliB.id, items: [{ cuentaCobrarId: ccB.id, monto: 400 }] })).rejects.toThrow("Cliente no encontrado")
    ccBIntacta()
  })

  it("A→B: cliente de B sin items válidos no crea un recibo huérfano en B (antes: items vacíos pasaban)", async () => {
    await expect(cobro({ clienteId: cliB.id, items: [] })).rejects.toThrow()
    await expect(cobro({ clienteId: cliB.id, items: [{ cuentaCobrarId: ccA.id, monto: 1 }] })).rejects.toBeInstanceOf(TenantViolationError)
    expect(recibos()).toHaveLength(0)
  })

  it("misma empresa pero CxC de otro cliente → no encontrada (el recibo no puede cruzar clientes)", async () => {
    await expect(cobro({ clienteId: cliA2.id })).rejects.toBeInstanceOf(TenantViolationError)
    expect(get("cuentaCobrar", ccA.id).saldo).toBe(1000)
  })

  it("empresaId de B con CxC de A → no encontrada", async () => {
    await expect(cobro({ empresaId: B })).rejects.toThrow()
    expect(get("cuentaCobrar", ccA.id).saldo).toBe(1000)
  })

  it("monto <= 0 / NaN y repetir la CxC superando el saldo se rechazan sin tocar nada", async () => {
    await expect(cobro({ items: [{ cuentaCobrarId: ccA.id, monto: -500 }] })).rejects.toThrow("mayor a 0")
    await expect(cobro({ items: [{ cuentaCobrarId: ccA.id, monto: Number.NaN }] })).rejects.toThrow()
    await expect(
      cobro({ items: [{ cuentaCobrarId: ccA.id, monto: 600 }, { cuentaCobrarId: ccA.id, monto: 600 }] }),
    ).rejects.toThrow("excede saldo")
    expect(get("cuentaCobrar", ccA.id)).toMatchObject({ saldo: 1000, montoPagado: 0 })
    expect(recibos()).toHaveLength(0)
  })

  it("dos cobros simultáneos que juntos superan el saldo: solo uno se aplica", async () => {
    const res = await Promise.allSettled([
      cobro({ items: [{ cuentaCobrarId: ccA.id, monto: 800 }] }),
      cobro({ items: [{ cuentaCobrarId: ccA.id, monto: 800 }] }),
    ])
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(get("cuentaCobrar", ccA.id)).toMatchObject({ saldo: 200, montoPagado: 800 })
    expect(recibos()).toHaveLength(1)
  })

  it("aplicarCobroCliente: cliente de otra empresa → no encontrado; camino feliz FIFO", async () => {
    await expect(new CobrosService().aplicarCobroCliente({ empresaId: A, clienteId: cliB.id, montoTotal: 100, medioPago: "efectivo" })).rejects.toBeInstanceOf(TenantViolationError)
    ccBIntacta()
    const r = await new CobrosService().aplicarCobroCliente({ empresaId: A, clienteId: cliA.id, montoTotal: 250, medioPago: "efectivo" })
    expect(r.montoTotal).toBe(250)
    expect(get("cuentaCobrar", ccA.id).saldo).toBe(750)
  })
})

describe("pagosService.registrarPago", () => {
  it("camino feliz: OP + saldo parcial; pago del resto → pagada", async () => {
    expect(await pago()).toMatchObject({ montoTotal: 400 })
    expect(get("cuentaPagar", cpA.id)).toMatchObject({ saldo: 600, montoPagado: 400, estado: "parcial" })
    await pago({ items: [{ cuentaPagarId: cpA.id, monto: 600 }] })
    expect(get("cuentaPagar", cpA.id)).toMatchObject({ saldo: 0, estado: "pagada" })
  })

  it("A→B: CxP de otra empresa con proveedor propio → TenantViolationError y B intacta", async () => {
    await expect(pago({ items: [{ cuentaPagarId: cpB.id, monto: 400 }] })).rejects.toBeInstanceOf(TenantViolationError)
    cpBIntacta()
  })

  it("A→B: proveedor de otra empresa (con CxP propia o ajena) → 'Proveedor no encontrado', sin OP ni SICORE en B", async () => {
    await expect(pago({ proveedorId: provB.id })).rejects.toThrow("Proveedor no encontrado") // CxP de A, proveedor de B (antes: creaba la OP en B)
    await expect(pago({ proveedorId: provB.id, items: [{ cuentaPagarId: cpB.id, monto: 400 }] })).rejects.toThrow("Proveedor no encontrado")
    await expect(pago({ proveedorId: provB.id, items: [] })).rejects.toThrow()
    expect(ordenes()).toHaveLength(0)
    expect(get("cuentaPagar", cpA.id).saldo).toBe(1000)
    cpBIntacta()
  })

  it("monto inválido y CxP repetida por encima del saldo → rechazado sin cambios", async () => {
    await expect(pago({ items: [{ cuentaPagarId: cpA.id, monto: -1 }] })).rejects.toThrow("mayor a 0")
    await expect(pago({ items: [{ cuentaPagarId: cpA.id, monto: 600 }, { cuentaPagarId: cpA.id, monto: 600 }] })).rejects.toThrow("excede saldo")
    expect(get("cuentaPagar", cpA.id)).toMatchObject({ saldo: 1000, montoPagado: 0 })
    expect(ordenes()).toHaveLength(0)
  })

  it("dos pagos simultáneos que superan el saldo: solo uno se aplica", async () => {
    const res = await Promise.allSettled([
      pago({ items: [{ cuentaPagarId: cpA.id, monto: 800 }] }),
      pago({ items: [{ cuentaPagarId: cpA.id, monto: 800 }] }),
    ])
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(get("cuentaPagar", cpA.id)).toMatchObject({ saldo: 200, montoPagado: 800 })
  })

  it("cheque propio: la cuenta emisora de otra empresa se rechaza; la propia se acepta", async () => {
    const cuentaA = db.seed("cuentaBancaria", { empresaId: A, clienteId: null, proveedorId: null })
    const cuentaB = db.seed("cuentaBancaria", { empresaId: B, clienteId: null, proveedorId: null })
    const cheque = (cuentaEmisorId: number) => ({ numero: "123", fechaEmision: "2026-12-01", fechaVencimiento: "2027-01-01", cuentaEmisorId })
    await expect(pago({ medioPago: "cheque", cheque: cheque(cuentaB.id) })).rejects.toBeInstanceOf(TenantViolationError)
    expect(db.rows("cheque")).toHaveLength(0)
    expect(ordenes()).toHaveLength(0)
    await pago({ medioPago: "cheque", cheque: cheque(cuentaA.id) })
    expect(db.rows("cheque")).toHaveLength(1)
    expect(db.rows("cheque")[0]).toMatchObject({ cuentaEmisorId: cuentaA.id, proveedorId: provA.id })
  })

  it("obtenerRetencionesSICORE exige empresa y filtra por relación (antes devolvía todas las empresas)", async () => {
    const spy = vi.spyOn(db.client.retencionSICORE, "findMany")
    await new PagosService().obtenerRetencionesSICORE(A, new Date("2026-01-01"), new Date("2026-12-31"))
    const where = spy.mock.calls[0][0].where
    expect(JSON.stringify(where.OR)).toBe(JSON.stringify([
      { proveedor: { empresaId: A } },
      { ordenPago: { proveedor: { empresaId: A } } },
      { compra: { empresaId: A } },
    ]))
    expect(PagosService.prototype.obtenerRetencionesSICORE.length).toBe(3)
  })
})

describe("callers — rutas", () => {
  it("POST /api/cuentas-cobrar/cobros (esquema completo) A→B: 404 y B intacta; camino feliz 201", async () => {
    let res = await postCobros(post("/api/cuentas-cobrar/cobros", { clienteId: cliA.id, items: [{ cuentaCobrarId: ccB.id, monto: 100 }], medioPago: "efectivo" }))
    expect(res.status).toBe(404)
    res = await postCobros(post("/api/cuentas-cobrar/cobros", { clienteId: cliB.id, items: [{ cuentaCobrarId: ccB.id, monto: 100 }], medioPago: "efectivo" }))
    expect(res.status).toBe(404)
    ccBIntacta()
    res = await postCobros(post("/api/cuentas-cobrar/cobros", { clienteId: cliA.id, items: [{ cuentaCobrarId: ccA.id, monto: 100 }], medioPago: "efectivo" }))
    expect(res.status).toBe(201)
    expect(get("cuentaCobrar", ccA.id).saldo).toBe(900)
  })

  it("POST /api/cuentas-cobrar/cobros (legacy) con CxC de B → 404 y B intacta", async () => {
    const res = await postCobros(post("/api/cuentas-cobrar/cobros", { cuentaCobrarId: ccB.id, monto: 100, medioPago: "efectivo" }))
    expect(res.status).toBe(404)
    ccBIntacta()
  })

  it("POST /api/cuentas-cobrar/cobrar con cliente de B → 404; camino feliz 200", async () => {
    let res = await postCobrarCliente(post("/api/cuentas-cobrar/cobrar", { clienteId: cliB.id, montoTotal: 100, medioPago: "efectivo" }))
    expect(res.status).toBe(404)
    ccBIntacta()
    res = await postCobrarCliente(post("/api/cuentas-cobrar/cobrar", { clienteId: cliA.id, montoTotal: 100, medioPago: "efectivo" }))
    expect(res.status).toBe(200)
    expect(get("cuentaCobrar", ccA.id).saldo).toBe(900)
  })

  it("POST /api/inmobiliaria/cobrar-alquiler (cobrar) con CxC de B → 404; camino feliz", async () => {
    let res = await postCobrarAlquiler(post("/api/inmobiliaria/cobrar-alquiler", { action: "cobrar", cuentaCobrarId: ccB.id }))
    expect(res.status).toBe(404)
    ccBIntacta()
    res = await postCobrarAlquiler(post("/api/inmobiliaria/cobrar-alquiler", { action: "cobrar", cuentaCobrarId: ccA.id }))
    expect((await res.json()).ok).toBe(true)
    expect(get("cuentaCobrar", ccA.id)).toMatchObject({ saldo: 0, estado: "pagada" })
  })

  it("POST /api/cuentas-pagar/pagos y /api/pagos: B → 404 (CxP, proveedor, legacy); camino feliz 201", async () => {
    const full = (proveedorId: number, cuentaPagarId: number) => ({ proveedorId, items: [{ cuentaPagarId, monto: 100 }], medioPago: "transferencia" })
    for (const [handler, url] of [[postPagosCP, "/api/cuentas-pagar/pagos"], [postPagos, "/api/pagos"]] as const) {
      expect((await handler(post(url, full(provA.id, cpB.id)))).status).toBe(404)
      expect((await handler(post(url, full(provB.id, cpA.id)))).status).toBe(404)
      expect((await handler(post(url, full(provB.id, cpB.id)))).status).toBe(404)
    }
    expect((await postPagosCP(post("/api/cuentas-pagar/pagos", { cuentaPagarId: cpB.id, monto: 100, medioPago: "transferencia" }))).status).toBe(404)
    cpBIntacta()
    expect(get("cuentaPagar", cpA.id).saldo).toBe(1000)
    expect((await postPagosCP(post("/api/cuentas-pagar/pagos", full(provA.id, cpA.id)))).status).toBe(201)
    expect((await postPagos(post("/api/pagos", full(provA.id, cpA.id)))).status).toBe(201)
    expect(get("cuentaPagar", cpA.id).saldo).toBe(800)
  })
})

describe("callers — webhooks de pago (Stripe / Mercado Pago)", () => {
  it("Stripe cxc-<id> de otra empresa → no aplica; propia → recibo", async () => {
    const bad = await aplicarPagoDeudorDesdeStripe({ empresaId: A, externalRef: `cxc-${ccB.id}`, monto: 100, stripeSessionId: "cs_1" })
    expect(bad).toMatchObject({ ok: false })
    ccBIntacta()
    const ok = await aplicarPagoDeudorDesdeStripe({ empresaId: A, externalRef: `cxc-${ccA.id}`, monto: 100, stripeSessionId: "cs_2" })
    expect(ok.ok).toBe(true)
    expect(get("cuentaCobrar", ccA.id).saldo).toBe(900)
  })

  it("Mercado Pago cxc-<id> de otra empresa → no aplica y la CxC de B queda intacta", async () => {
    const tx = db.seed("mercadoPagoTransaccion", { empresaId: A, conciliado: false, estado: "approved" })
    const r = await aplicarPagoDeudorDesdeMp({ empresaId: A, transaccionId: tx.id, externalRef: `cxc-${ccB.id}`, monto: 100, mpPaymentId: "mp_1" })
    expect(r).toMatchObject({ ok: false })
    ccBIntacta()
    expect(get("mercadoPagoTransaccion", tx.id).conciliado).toBe(false)
  })
})
