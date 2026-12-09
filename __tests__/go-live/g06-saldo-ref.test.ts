/**
 * G-06 (CLV-09 polish) — saldo de Oficios: confirmar-saldo / pagar-saldo / webhook MP (idempotencia, token inválido)
 * y referido viral EMP_{empresaId} del footer de /p/trabajo → signup.
 */
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mockPrisma = vi.hoisted(() => {
  const tx = {
    oficioTrabajo: { update: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })) },
    mercadoPagoTransaccion: { update: vi.fn() },
    caja: { findFirst: vi.fn() },
    movimientoCaja: { create: vi.fn() },
  }
  return {
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    _tx: tx,
    oficioTrabajo: { findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    mercadoPagoTransaccion: { findUnique: vi.fn(), update: vi.fn() },
    caja: { findFirst: vi.fn() },
    movimientoCaja: { create: vi.fn() },
    empresa: { findFirst: vi.fn() },
    parametroFiscal: { findFirst: vi.fn(), create: vi.fn() },
    cuentaCobrar: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  }
})
const mockObtenerConfigMP = vi.hoisted(() => vi.fn())
const mockCrearPreferenciaPago = vi.hoisted(() => vi.fn())
const mockProcesarWebhookMP = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }))
vi.mock("@/lib/mercadopago/mercadopago-service", () => ({
  obtenerConfigMP: mockObtenerConfigMP,
  crearPreferenciaPago: mockCrearPreferenciaPago,
  procesarWebhookMP: mockProcesarWebhookMP,
}))

import { aplicarSaldoOficioDesdeMp, confirmarSaldoOficioPorPaymentId } from "@/lib/oficios/aplicar-sena-mp"
import { POST as postConfirmarSaldo } from "@/app/api/oficios/publico/[token]/confirmar-saldo/route"
import { POST as postPagarSaldo } from "@/app/api/oficios/publico/[token]/pagar-saldo/route"
import { parseRefEmpresa, registrarReferidoEmpresa } from "@/lib/comercial/referido-empresa"

const params = (token: string) => ({ params: Promise.resolve({ token }) })
const jsonReq = (url: string, body: unknown) =>
  new NextRequest(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })

beforeEach(() => {
  vi.clearAllMocks()
})

describe("G-06: POST /api/oficios/publico/[token]/confirmar-saldo", () => {
  it("token inexistente / de otra empresa → 404 (antes 400)", async () => {
    mockPrisma.oficioTrabajo.findUnique.mockResolvedValueOnce(null)
    const res = await postConfirmarSaldo(
      jsonReq("https://claver.com.ar/api/oficios/publico/tok-x/confirmar-saldo", { paymentId: "pay-1" }),
      params("tok-x"),
    )
    expect(res.status).toBe(404)
    expect(mockProcesarWebhookMP).not.toHaveBeenCalled()
  })

  it("sin payment_id → 400 y no consulta nada", async () => {
    const res = await postConfirmarSaldo(
      jsonReq("https://claver.com.ar/api/oficios/publico/tok-1/confirmar-saldo", {}),
      params("tok-1"),
    )
    expect(res.status).toBe(400)
    expect(mockPrisma.oficioTrabajo.findUnique).not.toHaveBeenCalled()
  })

  it("camino feliz: MP aprobado y saldo conciliado → 200", async () => {
    mockPrisma.oficioTrabajo.findUnique
      .mockResolvedValueOnce({ id: "tr-1", empresaId: 9, saldoPagado: false })
      .mockResolvedValueOnce({ saldoPagado: true })
    mockObtenerConfigMP.mockResolvedValueOnce({ activo: true, accessToken: "MP" })
    mockProcesarWebhookMP.mockResolvedValueOnce({ estado: "approved" })

    const res = await postConfirmarSaldo(
      jsonReq("https://claver.com.ar/api/oficios/publico/tok-1/confirmar-saldo", { payment_id: "pay-1" }),
      params("tok-1"),
    )
    expect(res.status).toBe(200)
    expect((await res.json()).data).toMatchObject({ ok: true, trabajoId: "tr-1", saldoPagado: true })
    expect(mockProcesarWebhookMP).toHaveBeenCalledWith(9, "pay-1")
  })

  it("idempotente: saldo ya pagado → 200 skipped, no vuelve a procesar el pago en MP", async () => {
    mockPrisma.oficioTrabajo.findUnique.mockResolvedValueOnce({ id: "tr-1", empresaId: 9, saldoPagado: true })
    const res = await postConfirmarSaldo(
      jsonReq("https://claver.com.ar/api/oficios/publico/tok-1/confirmar-saldo", { paymentId: "pay-1" }),
      params("tok-1"),
    )
    expect(res.status).toBe(200)
    expect((await res.json()).data).toMatchObject({ skipped: true, reason: "already_paid" })
    expect(mockProcesarWebhookMP).not.toHaveBeenCalled()
    expect(mockPrisma._tx.movimientoCaja.create).not.toHaveBeenCalled()
  })

  it("pago MP no aprobado → 400", async () => {
    mockPrisma.oficioTrabajo.findUnique
      .mockResolvedValueOnce({ id: "tr-1", empresaId: 9, saldoPagado: false })
      .mockResolvedValueOnce({ saldoPagado: false })
    mockObtenerConfigMP.mockResolvedValueOnce({ activo: true, accessToken: "MP" })
    mockProcesarWebhookMP.mockResolvedValueOnce({ estado: "rejected" })
    const res = await postConfirmarSaldo(
      jsonReq("https://claver.com.ar/api/oficios/publico/tok-1/confirmar-saldo", { paymentId: "pay-2" }),
      params("tok-1"),
    )
    expect(res.status).toBe(400)
  })
})

describe("G-06: POST /api/oficios/publico/[token]/pagar-saldo", () => {
  const trabajoBase = {
    id: "tr-pub-1",
    empresaId: 9,
    tokenPublico: "tok-1",
    titulo: "Reparación caldera",
    montoAcordado: 100_000,
    porcentajeSena: 30,
    senaPagada: true,
    saldoPagado: false,
  }

  it("token inexistente → 404 y no crea preferencia", async () => {
    mockPrisma.oficioTrabajo.findUnique.mockResolvedValueOnce(null)
    const res = await postPagarSaldo(
      new NextRequest("https://claver.com.ar/api/oficios/publico/nope/pagar-saldo", { method: "POST" }),
      params("nope"),
    )
    expect(res.status).toBe(404)
    expect(mockCrearPreferenciaPago).not.toHaveBeenCalled()
  })

  it("camino feliz: preferencia MP por el saldo restante con external_reference OFICIO_SALDO_{id}", async () => {
    mockPrisma.oficioTrabajo.findUnique.mockResolvedValueOnce(trabajoBase)
    mockObtenerConfigMP.mockResolvedValueOnce({ activo: true, accessToken: "MP" })
    mockCrearPreferenciaPago.mockResolvedValueOnce({ id: "pref-1", initPoint: "https://mp/x" })
    const res = await postPagarSaldo(
      new NextRequest("https://claver.com.ar/api/oficios/publico/tok-1/pagar-saldo", { method: "POST" }),
      params("tok-1"),
    )
    expect(res.status).toBe(200)
    expect((await res.json()).data.montoSaldo).toBe(70_000)
    expect(mockCrearPreferenciaPago).toHaveBeenCalledWith(
      expect.objectContaining({ empresaId: 9, monto: 70_000, externalReference: "OFICIO_SALDO_tr-pub-1" }),
    )
  })

  it("idempotente: saldo ya cobrado → 409 sin crear otra preferencia", async () => {
    mockPrisma.oficioTrabajo.findUnique.mockResolvedValueOnce({ ...trabajoBase, saldoPagado: true })
    const res = await postPagarSaldo(
      new NextRequest("https://claver.com.ar/api/oficios/publico/tok-1/pagar-saldo", { method: "POST" }),
      params("tok-1"),
    )
    expect(res.status).toBe(409)
    expect(mockCrearPreferenciaPago).not.toHaveBeenCalled()
  })
})

describe("G-06: webhook MP aplicarSaldoOficioDesdeMp", () => {
  it("webhook repetido: no vuelve a marcar el trabajo ni a crear otro movimiento de caja", async () => {
    mockPrisma.mercadoPagoTransaccion.findUnique.mockResolvedValueOnce({ id: 55, conciliado: true, empresaId: 9, estado: "approved" })
    mockPrisma.oficioTrabajo.findFirst.mockResolvedValueOnce({ id: "abc", titulo: "T", saldoPagado: true, mpPaymentIdSaldo: "p", estado: "FINALIZADO" })
    const res = await aplicarSaldoOficioDesdeMp({ empresaId: 9, transaccionId: 55, externalRef: "OFICIO_SALDO_abc", monto: 70_000, mpPaymentId: "p" })
    expect(res).toMatchObject({ ok: true, skipped: true, reason: "already_paid" })
    expect(mockPrisma.$transaction).not.toHaveBeenCalled()
    expect(mockPrisma._tx.movimientoCaja.create).not.toHaveBeenCalled()
  })

  it("el trabajo se busca siempre con la empresa de la transacción MP (un ref de otra empresa no aplica)", async () => {
    mockPrisma.mercadoPagoTransaccion.findUnique.mockResolvedValueOnce({ id: 56, conciliado: false, empresaId: 9, estado: "approved" })
    mockPrisma.oficioTrabajo.findFirst.mockResolvedValueOnce(null) // trabajo de otra empresa
    const res = await aplicarSaldoOficioDesdeMp({ empresaId: 9, transaccionId: 56, externalRef: "OFICIO_SALDO_ajeno", monto: 1000, mpPaymentId: "p" })
    expect(res).toEqual({ ok: false, error: "Trabajo de oficio no encontrado" })
    expect(mockPrisma.oficioTrabajo.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "ajeno", empresaId: 9 } }),
    )
    expect(mockPrisma.$transaction).not.toHaveBeenCalled()
  })

  it("transacción MP de otra empresa → rechazado", async () => {
    mockPrisma.mercadoPagoTransaccion.findUnique.mockResolvedValueOnce({ id: 57, conciliado: false, empresaId: 3, estado: "approved" })
    const res = await aplicarSaldoOficioDesdeMp({ empresaId: 9, transaccionId: 57, externalRef: "OFICIO_SALDO_abc", monto: 1000, mpPaymentId: "p" })
    expect(res).toEqual({ ok: false, error: "Transacción no encontrada" })
  })

  it("confirmarSaldoOficioPorPaymentId con token inexistente devuelve 'Trabajo no encontrado'", async () => {
    mockPrisma.oficioTrabajo.findUnique.mockResolvedValueOnce(null)
    expect(await confirmarSaldoOficioPorPaymentId({ tokenPublico: "x", mpPaymentId: "p" })).toEqual({ ok: false, error: "Trabajo no encontrado" })
  })
})

describe("G-06: CuentaCobrar asociada al oficio", () => {
  it("trabajo sin cuentaCorrienteId (legacy o sin cliente): confirmar el saldo no toca cuentas_cobrar", async () => {
    mockPrisma.mercadoPagoTransaccion.findUnique.mockResolvedValueOnce({ id: 60, conciliado: false, empresaId: 9, estado: "approved" })
    mockPrisma.oficioTrabajo.findFirst.mockResolvedValueOnce({ id: "abc", titulo: "T", saldoPagado: false, mpPaymentIdSaldo: null, estado: "EN_CURSO" })
    mockPrisma._tx.caja.findFirst.mockResolvedValueOnce(null)
    const res = await aplicarSaldoOficioDesdeMp({ empresaId: 9, transaccionId: 60, externalRef: "OFICIO_SALDO_abc", monto: 1000, mpPaymentId: "p" })
    expect(res).toMatchObject({ ok: true, saldoPagado: true })
    expect(mockPrisma.cuentaCobrar.update).not.toHaveBeenCalled()
    expect(mockPrisma.cuentaCobrar.updateMany).not.toHaveBeenCalled()
  })
})

describe("G-06: referido viral EMP_{empresaId}", () => {
  it("parsea solo EMP_{dígitos}", () => {
    expect(parseRefEmpresa("EMP_12")).toBe(12)
    expect(parseRefEmpresa(" emp_7 ")).toBe(7)
    expect(parseRefEmpresa("EMP_")).toBeNull()
    expect(parseRefEmpresa("EMP_0")).toBeNull()
    expect(parseRefEmpresa("EMP_12abc")).toBeNull()
    expect(parseRefEmpresa("CONTADOR_PEREZ")).toBeNull()
    expect(parseRefEmpresa("12")).toBeNull()
    expect(parseRefEmpresa(null)).toBeNull()
  })

  it("registra el referido en ParametroFiscal de la empresa nueva (valor = empresa referidora)", async () => {
    mockPrisma.empresa.findFirst.mockResolvedValueOnce({ id: 9 })
    mockPrisma.parametroFiscal.findFirst.mockResolvedValueOnce(null)
    const r = await registrarReferidoEmpresa(50, "EMP_9")
    expect(r).toEqual({ registrado: true, referidorEmpresaId: 9 })
    expect(mockPrisma.empresa.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 9, activo: true, deletedAt: null } }),
    )
    expect(mockPrisma.parametroFiscal.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ empresaId: 50, clave: "signup_referido_empresa", valor: 9, categoria: "comercial" }),
    })
  })

  it("no registra ids inventados, auto-referidos ni pisa un referido previo", async () => {
    expect(await registrarReferidoEmpresa(50, "CODIGO_PARTNER")).toEqual({ registrado: false, motivo: "formato" })

    expect(await registrarReferidoEmpresa(9, "EMP_9")).toEqual({ registrado: false, motivo: "auto_referido" })

    mockPrisma.empresa.findFirst.mockResolvedValueOnce(null)
    expect(await registrarReferidoEmpresa(50, "EMP_999")).toEqual({ registrado: false, motivo: "referidor_inexistente" })

    mockPrisma.empresa.findFirst.mockResolvedValueOnce({ id: 9 })
    mockPrisma.parametroFiscal.findFirst.mockResolvedValueOnce({ id: 1 })
    expect(await registrarReferidoEmpresa(50, "EMP_9")).toEqual({ registrado: false, motivo: "ya_registrado" })
    expect(mockPrisma.parametroFiscal.create).not.toHaveBeenCalled()
  })
})
