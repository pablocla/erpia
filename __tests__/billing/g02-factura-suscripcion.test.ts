/**
 * G-02 (CLV-11) — Factura A/B automática de Claver al suscriptor.
 * Prisma en memoria (con @@unique empresaId+clave+pais) para probar idempotencia
 * y aislamiento entre dos empresas sin base real.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { NextRequest } from "next/server"

type Row = Record<string, any>

const h = vi.hoisted(() => {
  const state = {
    mpMock: false,
    authEmpresaId: 10,
    seq: 1000,
    empresas: [] as Row[],
    parametros: [] as Row[],
    clientes: [] as Row[],
    facturas: [] as Row[],
  }
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true
      if (v && typeof v === "object" && !(v instanceof Date) && Array.isArray((v as Row).in)) {
        return (v as Row).in.includes(row[k])
      }
      return row[k] === v
    })
  const uniqueWhere = (where: Row) =>
    where.empresaId_clave_pais ? where.empresaId_clave_pais : where
  const p2002 = () => Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
  const tick = () => new Promise((r) => setTimeout(r, 0))

  const parametroFiscal = {
    findFirst: vi.fn(async ({ where }: Row) => state.parametros.find((r) => matches(r, where)) ?? null),
    findUnique: vi.fn(async ({ where }: Row) => state.parametros.find((r) => matches(r, uniqueWhere(where))) ?? null),
    findMany: vi.fn(async ({ where }: Row) =>
      state.parametros.filter((r) => matches(r, where)).sort((a, b) => b.createdAt - a.createdAt),
    ),
    create: vi.fn(async ({ data }: Row) => {
      await tick()
      if (state.parametros.some((r) => r.empresaId === data.empresaId && r.clave === data.clave && r.pais === (data.pais ?? null))) {
        throw p2002()
      }
      const row = { id: ++state.seq, pais: null, createdAt: new Date(), updatedAt: new Date(), ...data }
      state.parametros.push(row)
      return row
    }),
    update: vi.fn(async ({ where, data }: Row) => {
      const row = state.parametros.find((r) => matches(r, uniqueWhere(where)))
      if (!row) throw new Error("not found")
      Object.assign(row, data, { updatedAt: new Date() })
      return row
    }),
    upsert: vi.fn(async ({ where, update, create }: Row) => {
      const row = state.parametros.find((r) => matches(r, uniqueWhere(where)))
      if (row) return Object.assign(row, update)
      const n = { id: ++state.seq, createdAt: new Date(), updatedAt: new Date(), ...create }
      state.parametros.push(n)
      return n
    }),
    deleteMany: vi.fn(async ({ where }: Row) => {
      const before = state.parametros.length
      state.parametros = state.parametros.filter((r) => !matches(r, where))
      return { count: before - state.parametros.length }
    }),
  }

  const prisma = {
    parametroFiscal,
    empresa: {
      findFirst: vi.fn(async ({ where }: Row) => state.empresas.find((r) => matches(r, where)) ?? null),
      findUnique: vi.fn(async ({ where }: Row) => state.empresas.find((r) => matches(r, where)) ?? null),
      update: vi.fn(async ({ where, data }: Row) => {
        const row = state.empresas.find((r) => matches(r, where))
        if (!row) throw new Error("empresa not found")
        return Object.assign(row, data)
      }),
    },
    cliente: {
      findFirst: vi.fn(async ({ where }: Row) => state.clientes.find((r) => matches(r, where)) ?? null),
      create: vi.fn(async ({ data }: Row) => {
        const row = { id: ++state.seq, ...data }
        state.clientes.push(row)
        return row
      }),
    },
    factura: {
      findFirst: vi.fn(async ({ where }: Row) => {
        const rows = state.facturas.filter((r) => matches(r, where)).sort((a, b) => b.numero - a.numero)
        return rows[0] ?? null
      }),
      create: vi.fn(async ({ data }: Row) => {
        const { lineas, ...rest } = data
        const row = { id: ++state.seq, qrBase64: null, ...rest, lineas: lineas?.create ?? [] }
        state.facturas.push(row)
        return row
      }),
    },
    suscripcionModulo: { upsert: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({ count: 0 })) },
    productoComercial: { findUnique: vi.fn(async () => null) },
    mercadoPagoConfig: { findMany: vi.fn(async () => []) },
  }

  return {
    state,
    prisma,
    solicitarCae: vi.fn(),
    comisiones: vi.fn(async () => ({ creadas: 0 })),
  }
})

vi.mock("@/lib/prisma", () => ({ prisma: h.prisma, default: h.prisma }))
vi.mock("@/lib/afip/solicitar-cae-factura", () => ({ solicitarCaeFactura: h.solicitarCae }))
vi.mock("@/lib/partners/affiliate-service", () => ({ registrarComisionesPorPago: h.comisiones }))
vi.mock("@/lib/partners/partner-wallet-service", () => ({
  tryPayWithPartnerCredit: vi.fn(async () => ({ paid: false })),
}))
vi.mock("@/lib/comercial/ofertas-comerciales", () => ({
  getOfertaEmpresa: vi.fn(async () => ({
    id: "core",
    nombre: "Claver Core",
    monetizar: ["core.claver"],
    precioPackArs: 29_900,
  })),
  resolvePrecioSku: vi.fn(() => 29_900),
}))
vi.mock("@/lib/config/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/config/env")>()),
  getMpAccessToken: () => "TEST-token",
  isMpMockMode: () => h.state.mpMock,
}))
vi.mock("@/lib/auth/webhook-guard", () => ({ validarFirmaWebhook: () => true }))
vi.mock("@/lib/ops/platform-events", () => ({ recordPlatformEvent: vi.fn() }))
vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(async () => ({
    ok: true,
    auth: { userId: 1, email: "owner@test.com.ar", rol: "dueno", empresaId: h.state.authEmpresaId },
  })),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

import { POST as createSubscriptionPOST } from "@/app/api/billing/create-subscription/route"
import { POST as subscribePOST } from "@/app/api/billing/subscribe/route"
import { POST as webhookPOST } from "@/app/api/webhooks/mercadopago/route"
import { GET as comprobantesGET } from "@/app/api/billing/comprobantes/route"
import { GET as pdfGET } from "@/app/api/billing/comprobantes/[id]/pdf/route"
import { handleMercadoPagoWebhook } from "@/lib/billing/mercadopago-subscription"
import { onSuscripcionPagada } from "@/lib/billing/facturacion-suscripcion"
import { guardarDatosFiscalesSuscriptor } from "@/lib/billing/datos-fiscales-suscriptor"
import { registrarComprobanteSuscripcion } from "@/lib/billing/comprobantes-suscripcion"

const CLAVER = 1
const EMP_A = 10
const EMP_B = 20
const fetchMock = vi.fn()

function req(url: string, init?: { method?: string; body?: unknown }) {
  return new NextRequest(`http://localhost${url}`, {
    method: init?.method ?? "GET",
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
}

function comprobantesDe(empresaId: number) {
  return h.state.parametros
    .filter((p) => p.empresaId === empresaId && p.categoria === "suscripcion_cbte")
    .map((p) => ({ id: p.id, ...JSON.parse(p.descripcion) }))
}

function configurarEmisor() {
  process.env.CLAVER_EMISOR_CUIT = "30-70000001-6"
  process.env.CLAVER_EMISOR_PUNTO_VENTA = "5"
}

async function webhookAuthorized(empresaId: number, eventId: string) {
  const sub = `sub_${empresaId}`
  h.state.empresas.find((e) => e.id === empresaId)!.mpSubscriptionId = sub
  return webhookPOST(
    req("/api/webhooks/mercadopago", {
      method: "POST",
      body: { id: eventId, type: "subscription_preapproval", action: "created", data: { id: sub } },
    }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  h.state.mpMock = false
  h.state.authEmpresaId = EMP_A
  h.state.parametros = []
  h.state.clientes = []
  h.state.facturas = []
  h.state.empresas = [
    { id: CLAVER, cuit: "30700000016", razonSocial: "Claver SAS", puntoVenta: 1, certificadoCRT: "crt", certificadoKEY: "key", email: null, mpSubscriptionStatus: null, condicionIva: "Responsable Inscripto" },
    { id: EMP_A, cuit: "30-71234567-1", razonSocial: "Ferretería A SRL", nombre: "Ferretería A", puntoVenta: 1, email: "a@test.com.ar", mpSubscriptionStatus: null, condicionIva: "Responsable Inscripto" },
    { id: EMP_B, cuit: "20-12345678-6", razonSocial: "Juan Pérez", nombre: "Pérez", puntoVenta: 1, email: "b@test.com.ar", mpSubscriptionStatus: null, condicionIva: "Monotributista" },
  ]
  delete process.env.CLAVER_EMISOR_CUIT
  delete process.env.CLAVER_EMISOR_PUNTO_VENTA
  h.solicitarCae.mockResolvedValue({ ok: true, cae: "74123456789012", vencimientoCAE: "2026-12-19T03:00:00.000Z" })
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ id: "pre_1", init_point: "https://mp.test/checkout", status: "pending" }), { status: 200 }),
  )
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("G-02 checkout: datos fiscales antes de Mercado Pago", () => {
  it("sin datos fiscales → 400 DATOS_FISCALES_REQUERIDOS y no llama a MP", async () => {
    const res = await createSubscriptionPOST(req("/api/billing/create-subscription", { method: "POST", body: {} }))
    const data = await res.json()
    expect(res.status).toBe(400)
    expect(data.code).toBe("DATOS_FISCALES_REQUERIDOS")
    expect(data.error).toMatch(/CUIT/)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(h.prisma.empresa.update).not.toHaveBeenCalled()
  })

  it("CUIT con dígito verificador inválido → 400 con campo cuit, sin MP", async () => {
    const res = await createSubscriptionPOST(
      req("/api/billing/create-subscription", {
        method: "POST",
        body: { datosFiscales: { cuit: "30-71234567-2", razonSocial: "Ferretería A SRL", condicionIva: "RI" } },
      }),
    )
    const data = await res.json()
    expect(res.status).toBe(400)
    expect(data.campos).toEqual(["cuit"])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("falta condición IVA en /api/billing/subscribe → 400 sin MP", async () => {
    const res = await subscribePOST(
      req("/api/billing/subscribe", {
        method: "POST",
        body: { sku: "pos.core", datosFiscales: { cuit: "30-71234567-1", razonSocial: "Ferretería A SRL" } },
      }),
    )
    expect(res.status).toBe(400)
    expect((await res.json()).campos).toContain("condicionIva")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("con datos completos guarda en ParametroFiscal (sin tocar Empresa) y recién ahí va a MP", async () => {
    const res = await createSubscriptionPOST(
      req("/api/billing/create-subscription", {
        method: "POST",
        body: { datosFiscales: { cuit: "30712345671", razonSocial: "Ferretería A SRL", condicionIva: "Responsable Inscripto" } },
      }),
    )
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain("/preapproval")
    const guardado = h.state.parametros.find((p) => p.empresaId === EMP_A && p.clave === "suscripcion_datos_fiscales")
    expect(JSON.parse(guardado!.descripcion)).toMatchObject({ cuit: "30-71234567-1", condicionIva: "RI" })
    // Empresa.cuit / condicionIva no se modifican (gobiernan la facturación propia del tenant)
    expect(h.prisma.empresa.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ condicionIva: expect.anything() }) }),
    )
  })
})

describe("G-02 webhook authorized → Factura A/B", () => {
  it("RI → Factura A (tipoCbte 1) emitida con CAE desde la cuenta de Claver", async () => {
    configurarEmisor()
    h.state.mpMock = true
    await guardarDatosFiscalesSuscriptor(EMP_A, { cuit: "30-71234567-1", razonSocial: "Ferretería A SRL", condicionIva: "RI" })

    const res = await webhookAuthorized(EMP_A, "evt-a-1")
    expect(res.status).toBe(200)

    const [c] = comprobantesDe(EMP_A)
    expect(c).toMatchObject({ tipo: "A", tipoCbte: 1, estado: "emitida", cae: "74123456789012" })
    expect(c.neto).toBeGreaterThan(0)
    expect(c.iva).toBeCloseTo(c.neto * 0.21, 2)
    expect(c.total).toBeCloseTo(c.neto + c.iva, 2)
    const factura = h.state.facturas.find((f) => f.id === c.facturaId)!
    expect(factura).toMatchObject({ empresaId: CLAVER, tipo: "A", tipoCbte: 1, puntoVenta: 5, numero: 1, concepto: 2 })
    expect(h.state.clientes.find((cl) => cl.id === factura.clienteId)).toMatchObject({
      empresaId: CLAVER,
      cuit: "30-71234567-1",
      condicionIva: "Responsable Inscripto",
    })
    expect(h.solicitarCae).toHaveBeenCalledWith(factura.id)
  })

  it.each([
    ["MONOTRIBUTO", "20-12345678-6"],
    ["CF", ""],
  ])("%s → Factura B (tipoCbte 6)", async (condicionIva, cuit) => {
    configurarEmisor()
    await guardarDatosFiscalesSuscriptor(EMP_B, { cuit, razonSocial: "Juan Pérez", condicionIva })
    const r = await onSuscripcionPagada({ empresaId: EMP_B, skus: ["core.claver"], montoOverride: 29_900 })
    expect(r.comprobante).toMatchObject({ tipo: "B", estado: "emitida" })
    const [c] = comprobantesDe(EMP_B)
    expect(c).toMatchObject({ tipo: "B", tipoCbte: 6 })
    expect(h.state.facturas.find((f) => f.id === c.facturaId)).toMatchObject({ empresaId: CLAVER, tipo: "B", tipoCbte: 6 })
  })

  it("usa el monto cobrado por MP (anual) para la factura cuando el preapproval lo informa", async () => {
    configurarEmisor()
    await guardarDatosFiscalesSuscriptor(EMP_A, { cuit: "30-71234567-1", razonSocial: "Ferretería A SRL", condicionIva: "RI" })
    h.state.empresas.find((e) => e.id === EMP_A)!.mpSubscriptionId = "sub_anual"
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "authorized",
          external_reference: "claver-empresa-10-sku-core.claver-annual",
          auto_recurring: { transaction_amount: 361_790 },
        }),
        { status: 200 },
      ),
    )
    await handleMercadoPagoWebhook({ id: "evt-anual", type: "subscription_preapproval", data: { id: "sub_anual" } })
    const [c] = comprobantesDe(EMP_A)
    expect(c).toMatchObject({ neto: 299_000, iva: 62_790, total: 361_790 })
  })
})

describe("G-02 encolado: el cobro nunca se rompe", () => {
  it("cuenta emisora sin configurar → comprobante pendiente y webhook 200", async () => {
    h.state.mpMock = true
    await guardarDatosFiscalesSuscriptor(EMP_A, { cuit: "30-71234567-1", razonSocial: "Ferretería A SRL", condicionIva: "RI" })
    const res = await webhookAuthorized(EMP_A, "evt-sin-emisor")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true })
    const [c] = comprobantesDe(EMP_A)
    expect(c).toMatchObject({ estado: "pendiente", motivoPendiente: "emisor_no_configurado", tipo: "A" })
    expect(h.solicitarCae).not.toHaveBeenCalled()
    expect(h.state.facturas).toHaveLength(0)
  })

  it("AFIP rechaza o tira excepción → pendiente con error, webhook 200", async () => {
    configurarEmisor()
    h.state.mpMock = true
    h.solicitarCae.mockRejectedValueOnce(new Error("ETIMEDOUT wsfe"))
    await guardarDatosFiscalesSuscriptor(EMP_A, { cuit: "30-71234567-1", razonSocial: "Ferretería A SRL", condicionIva: "RI" })
    const res = await webhookAuthorized(EMP_A, "evt-afip-down")
    expect(res.status).toBe(200)
    const [c] = comprobantesDe(EMP_A)
    expect(c).toMatchObject({ estado: "pendiente", motivoPendiente: "afip_error", ultimoError: "ETIMEDOUT wsfe" })
    expect(c.facturaId).toBeTruthy()

    // Reintento del mismo período: reusa la misma Factura, no crea otra
    await registrarComprobanteSuscripcion({ empresaId: EMP_A, skus: ["core.claver"], montoNeto: 29_900 })
    expect(h.state.facturas).toHaveLength(1)
    expect(comprobantesDe(EMP_A)[0]).toMatchObject({ estado: "emitida", intentos: 2 })
  })

  it("sin datos fiscales confirmados (suscripción vieja) → encolado, no inventa receptor", async () => {
    configurarEmisor()
    const r = await onSuscripcionPagada({ empresaId: EMP_A, skus: ["core.claver"], montoOverride: 29_900 })
    expect(r.comprobante?.estado).toBe("sin_datos_fiscales")
    expect(h.state.facturas).toHaveLength(0)
    expect(comprobantesDe(EMP_A)[0]).toMatchObject({ estado: "pendiente", motivoPendiente: "datos_fiscales_faltantes" })
  })
})

describe("G-02 idempotencia", () => {
  it("el mismo webhook dos veces → una sola factura", async () => {
    configurarEmisor()
    h.state.mpMock = true
    await guardarDatosFiscalesSuscriptor(EMP_A, { cuit: "30-71234567-1", razonSocial: "Ferretería A SRL", condicionIva: "RI" })
    expect((await webhookAuthorized(EMP_A, "evt-dup")).status).toBe(200)
    expect((await webhookAuthorized(EMP_A, "evt-dup")).status).toBe(200)
    expect(comprobantesDe(EMP_A)).toHaveLength(1)
    expect(h.state.facturas).toHaveLength(1)
    expect(h.solicitarCae).toHaveBeenCalledTimes(1)
  })

  it("dos confirmaciones concurrentes del mismo período → un comprobante (unique empresa+clave)", async () => {
    configurarEmisor()
    await guardarDatosFiscalesSuscriptor(EMP_A, { cuit: "30-71234567-1", razonSocial: "Ferretería A SRL", condicionIva: "RI" })
    const [r1, r2] = await Promise.all([
      onSuscripcionPagada({ empresaId: EMP_A, skus: ["core.claver"], montoOverride: 29_900 }),
      onSuscripcionPagada({ empresaId: EMP_A, skus: ["core.claver"], montoOverride: 29_900 }),
    ])
    expect([r1.comprobante?.duplicado, r2.comprobante?.duplicado].sort()).toEqual([false, true])
    expect(comprobantesDe(EMP_A)).toHaveLength(1)
    expect(h.state.facturas).toHaveLength(1)
  })
})

describe("G-02 listado y descarga limitados a la empresa", () => {
  async function sembrarDosEmpresas() {
    configurarEmisor()
    await guardarDatosFiscalesSuscriptor(EMP_A, { cuit: "30-71234567-1", razonSocial: "Ferretería A SRL", condicionIva: "RI" })
    await guardarDatosFiscalesSuscriptor(EMP_B, { cuit: "20-12345678-6", razonSocial: "Juan Pérez", condicionIva: "MONOTRIBUTO" })
    await onSuscripcionPagada({ empresaId: EMP_A, skus: ["core.claver"], montoOverride: 29_900 })
    await onSuscripcionPagada({ empresaId: EMP_B, skus: ["core.claver"], montoOverride: 20_000 })
    return { idA: comprobantesDe(EMP_A)[0].id as number, idB: comprobantesDe(EMP_B)[0].id as number }
  }

  it("GET /api/billing/comprobantes solo devuelve los de la empresa del usuario", async () => {
    const { idA, idB } = await sembrarDosEmpresas()
    h.state.authEmpresaId = EMP_B
    const res = await comprobantesGET(req("/api/billing/comprobantes"))
    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data.comprobantes.map((c: { id: number }) => c.id)).toEqual([idB])
    expect(data.comprobantes.map((c: { id: number }) => c.id)).not.toContain(idA)
    expect(data.comprobantes[0]).toMatchObject({ tipo: "B", estado: "emitida", total: 24_200 })
  })

  it("PDF de un comprobante de otra empresa → 404; el propio → application/pdf", async () => {
    const { idA, idB } = await sembrarDosEmpresas()
    h.state.authEmpresaId = EMP_B
    // @react-pdf (yoga wasm) usa fetch real para cargar su binario
    vi.unstubAllGlobals()

    const ajeno = await pdfGET(req(`/api/billing/comprobantes/${idA}/pdf`), { params: Promise.resolve({ id: String(idA) }) })
    expect(ajeno.status).toBe(404)

    const propio = await pdfGET(req(`/api/billing/comprobantes/${idB}/pdf`), { params: Promise.resolve({ id: String(idB) }) })
    expect(propio.status).toBe(200)
    expect(propio.headers.get("content-type")).toBe("application/pdf")
    const buf = Buffer.from(await propio.arrayBuffer())
    expect(buf.subarray(0, 4).toString()).toBe("%PDF")
    expect(buf.length).toBeGreaterThan(1000)
  }, 30_000)

  it("datos fiscales de otra empresa no aplican: el parámetro de un datos-fiscales ajeno no se lista como comprobante", async () => {
    await sembrarDosEmpresas()
    h.state.authEmpresaId = EMP_A
    const res = await comprobantesGET(req("/api/billing/comprobantes"))
    const data = await res.json()
    expect(data.comprobantes).toHaveLength(1)
    expect(data.comprobantes[0].tipo).toBe("A")
  })
})
