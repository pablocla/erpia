import { beforeEach, describe, expect, it, vi } from "vitest"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/academy/cobro", () => ({
  iniciarCobroAcademy: vi.fn(),
}))

vi.mock("@/lib/stripe/aplicar-pago-stripe", () => ({
  aplicarPagoDeudorDesdeStripe: vi.fn(),
}))

vi.mock("@/lib/ops/platform-events", () => ({
  recordPlatformEvent: vi.fn(),
}))

vi.mock("@/lib/automation/n8n-bridge", () => ({
  emitToN8n: vi.fn(),
}))

vi.mock("@/lib/automation/sign-payload", () => ({
  buildIdempotencyKey: vi.fn(() => "k"),
}))

import { iniciarCobroAcademy } from "@/lib/academy/cobro"
import { crearCheckoutCurso } from "@/lib/academy/checkout-service"
import { activarMatriculaPorPago } from "@/lib/academy/activar-matricula-pago"
import { handleStripeWebhookEvent } from "@/lib/stripe/stripe-webhook"
import { procesarWebhookMP } from "@/lib/mercadopago/mercadopago-service"
import { aplicarPagoDeudorDesdeStripe } from "@/lib/stripe/aplicar-pago-stripe"

type MatriculaRow = {
  id: number
  empresaId: number
  cursoId: number
  emailAlumno: string
  nombreAlumno: string
  estado: string
  cuotasTotales: number
  cuotasPagas: number
  montoTotal: number
  moneda: string
  referidoCodigo: string | null
  paymentProvider: string
  externalPaymentId: string | null
  accesoToken: string | null
  curso: { comisionAfiliadoPct: number }
}

let matricula: MatriculaRow | null = null

const checkoutInput = {
  slug: "compra-autos",
  nombre: "Ana Setter",
  email: "ana@autos.test",
  telefono: "111",
  moneda: "ARS" as const,
  cuotas: 3,
  referidoCodigo: "setter-ana",
  origin: "https://claver.test",
}

function coincide(where: Record<string, unknown> | undefined, row: MatriculaRow): boolean {
  if (!where) return true
  if (where.id != null && where.id !== row.id) return false
  if (where.empresaId != null && where.empresaId !== row.empresaId) return false
  if (where.cursoId != null && where.cursoId !== row.cursoId) return false
  if (where.emailAlumno != null && where.emailAlumno !== row.emailAlumno) return false
  if (where.estado != null && where.estado !== row.estado) return false
  if (where.accesoToken != null && where.accesoToken !== row.accesoToken) return false
  return true
}

beforeEach(() => {
  vi.clearAllMocks()
  matricula = null
  mockPrismaClient.academyCurso.findFirst.mockImplementation(async (args?: { where?: { slug?: string } }) => {
    if (args?.where?.slug && args.where.slug !== "compra-autos") return null
    return {
      id: 4,
      empresaId: 9,
      slug: "compra-autos",
      estado: "publicado",
      titulo: "Compra y venta",
      precioArs: 90000,
      precioUsd: 79,
      cuotasMax: 3,
    }
  })
  mockPrismaClient.academyMatricula.findFirst.mockImplementation(async (args?: { where?: Record<string, unknown> }) => {
    if (!matricula || !coincide(args?.where, matricula)) return null
    return matricula
  })
  mockPrismaClient.academyMatricula.create.mockImplementation(async ({ data }: { data: MatriculaRow }) => {
    matricula = {
      id: 77,
      cuotasPagas: 0,
      estado: "pendiente_pago",
      externalPaymentId: null,
      curso: { comisionAfiliadoPct: 20 },
      ...data,
    }
    return matricula
  })
  mockPrismaClient.academyMatricula.update.mockImplementation(async ({ data }: { data: Partial<MatriculaRow> }) => {
    matricula = { ...matricula!, ...data }
    return matricula
  })
  vi.mocked(iniciarCobroAcademy).mockResolvedValue({
    ok: true,
    url: "https://mp.test/checkout",
    paymentId: "pref-1",
  })
  mockPrismaClient.mercadoPagoConfig.findUnique.mockResolvedValue({
    id: 3,
    empresaId: 9,
    accessToken: "TEST-token",
    webhookSecret: null,
  })
  mockPrismaClient.mercadoPagoTransaccion.upsert.mockResolvedValue({ id: 8 })
})

describe("checkout de academia", () => {
  it("crea la matrícula pendiente y guarda el cobro con prefijo checkout", async () => {
    const result = await crearCheckoutCurso(checkoutInput)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.idempotent).toBe(false)
    expect(result.externalReference).toBe("ACAD_9_77")
    expect(result.checkoutUrl).toBe("https://mp.test/checkout")
    expect(mockPrismaClient.academyMatricula.create).toHaveBeenCalledTimes(1)
    const creado = mockPrismaClient.academyMatricula.create.mock.calls[0][0].data
    expect(creado.estado).toBe("pendiente_pago")
    expect(creado.referidoCodigo).toBe("setter-ana")
    expect(creado.empresaId).toBe(9)
    expect(matricula?.externalPaymentId).toBe("checkout:pref-1")
    expect(iniciarCobroAcademy).toHaveBeenCalledWith(expect.objectContaining({ externalReference: "ACAD_9_77", moneda: "ARS" }))
  })

  it("un segundo checkout del mismo pendiente no vuelve a cobrar", async () => {
    await crearCheckoutCurso(checkoutInput)
    const segundo = await crearCheckoutCurso(checkoutInput)
    expect(segundo.ok && segundo.idempotent).toBe(true)
    if (segundo.ok) expect(segundo.checkoutUrl).toBeNull()
    expect(mockPrismaClient.academyMatricula.create).toHaveBeenCalledTimes(1)
    expect(iniciarCobroAcademy).toHaveBeenCalledTimes(1)
  })

  it("el demo sin fila publicada responde 503 y no crea matrícula", async () => {
    mockPrismaClient.academyCurso.findFirst.mockResolvedValue(null)
    const result = await crearCheckoutCurso({ ...checkoutInput, slug: "demo-autos" })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.status).toBe(503)
    expect(mockPrismaClient.academyMatricula.create).not.toHaveBeenCalled()
  })
})

describe("activación idempotente ACAD_", () => {
  it("acredita una cuota, la comisión del referido y no duplica el mismo pago", async () => {
    await crearCheckoutCurso(checkoutInput)
    const primero = await activarMatriculaPorPago({
      externalReference: "ACAD_9_77",
      paymentId: "mp-pay-1",
      provider: "mercadopago",
      monto: 30000,
    })
    expect(primero.ok).toBe(true)
    if (!primero.ok) return
    expect(primero.idempotent).toBe(false)
    expect(primero.estado).toBe("activa")
    expect(primero.cuotasPagas).toBe(1)
    expect(primero.referidoCodigo).toBe("setter-ana")
    expect(primero.comisionAcreditada).toBe(6000)
    expect(primero.listoParaFacturaArca).toBe(true)

    const repetido = await activarMatriculaPorPago({
      externalReference: "ACAD_9_77",
      paymentId: "mp-pay-1",
      provider: "mercadopago",
    })
    expect(repetido.ok && repetido.idempotent).toBe(true)
    if (repetido.ok) {
      expect(repetido.cuotasPagas).toBe(1)
      expect(repetido.comisionAcreditada).toBe(0)
    }
    expect(matricula?.cuotasPagas).toBe(1)
    expect(matricula?.externalPaymentId).toBe("mp-pay-1")
  })

  it("el webhook de Stripe activa ACAD_ y un reintento no vuelve a acreditar", async () => {
    await crearCheckoutCurso(checkoutInput)
    const event = {
      id: "evt_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_1",
          amount_total: 9_000_000,
          currency: "ars",
          metadata: { external_reference: "ACAD_9_77", empresaId: "9" },
        },
      },
    }
    const primera = await handleStripeWebhookEvent(event)
    const segunda = await handleStripeWebhookEvent(event)
    expect(primera.handled).toBe(true)
    expect(segunda.handled).toBe(true)
    expect(matricula?.estado).toBe("activa")
    expect(matricula?.cuotasPagas).toBe(1)
    expect(matricula?.externalPaymentId).toBe("cs_test_1")
    expect(aplicarPagoDeudorDesdeStripe).not.toHaveBeenCalled()
  })

  it("el webhook de Mercado Pago acredita ACAD_ y no concilia un pedido", async () => {
    await crearCheckoutCurso(checkoutInput)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "approved",
        transaction_amount: 30000,
        external_reference: "ACAD_9_77",
        transaction_details: { net_received_amount: 29000 },
        fee_details: [{ amount: 1000 }],
        payment_type_id: "account_money",
        description: "Curso",
        payer: { email: "ana@autos.test" },
        date_approved: "2026-12-10T12:00:00.000Z",
      }),
    })
    vi.stubGlobal("fetch", fetchMock)
    await procesarWebhookMP(9, "mp-real-1")
    await procesarWebhookMP(9, "mp-real-1")
    vi.unstubAllGlobals()
    expect(matricula?.estado).toBe("activa")
    expect(matricula?.cuotasPagas).toBe(1)
    expect(matricula?.externalPaymentId).toBe("mp-real-1")
    expect(mockPrismaClient.pedidoVenta.findFirst).not.toHaveBeenCalled()
  })
})
