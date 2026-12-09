import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mockPrisma = vi.hoisted(() => {
  const tx = {
    oficioTrabajo: { update: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })) },
    mercadoPagoTransaccion: { update: vi.fn() },
    caja: { findFirst: vi.fn() },
    movimientoCaja: { create: vi.fn() },
    cuentaCobrar: { findFirst: vi.fn(), updateMany: vi.fn() },
  }
  return {
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    _tx: tx,
    oficioTrabajo: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
    mercadoPagoTransaccion: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    caja: {
      findFirst: vi.fn(),
    },
    movimientoCaja: {
      create: vi.fn(),
    },
  }
})

const mockObtenerConfigMP = vi.hoisted(() => vi.fn())
const mockCrearPreferenciaPago = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}))

vi.mock("@/lib/mercadopago/mercadopago-service", () => ({
  obtenerConfigMP: mockObtenerConfigMP,
  crearPreferenciaPago: mockCrearPreferenciaPago,
  procesarWebhookMP: vi.fn(),
}))

import { calcularPrecioVentaAr } from "@/lib/comercial/calculadora-precio"
import { registrarCobroSaldoTrabajo } from "@/lib/oficios/oficios-service"
import {
  aplicarSaldoOficioDesdeMp,
  isOficioSaldoRef,
  parseOficioSaldoRef,
} from "@/lib/oficios/aplicar-sena-mp"
import { POST as postPagarSaldo } from "@/app/api/oficios/publico/[token]/pagar-saldo/route"
import sitemap from "@/app/sitemap"

describe("Batch 3: G-05..G-08 (Calculadora, Preview, Oficios Saldo MP/Caja)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe("G-07: Calculadora comercial Argentina (/calcular-precio)", () => {
    it("calcula precio final desde neto deseado compensando IVA + MP + IIBB", () => {
      const res = calcularPrecioVentaAr({
        montoObjetivo: 100_000,
        modo: "desde_neto",
        alicuotaIvaPct: 21,
        comisionMpPct: 6.29,
        alicuotaIibbPct: 3.5,
      })

      expect(res.precioFinalCliente).toBeGreaterThan(100_000)
      expect(Math.abs(res.netoEnBolsillo - 100_000)).toBeLessThanOrEqual(2)
      expect(res.montoIva).toBeGreaterThan(0)
      expect(res.comisionMp).toBeGreaterThan(0)
      expect(res.ivaComisionMp).toBeGreaterThan(0)
      expect(res.retencionIibb).toBeGreaterThan(0)
    })

    it("desglosa neto en bolsillo desde precio final al público (Monotributo transferencia)", () => {
      const res = calcularPrecioVentaAr({
        montoObjetivo: 50_000,
        modo: "desde_precio_final",
        alicuotaIvaPct: 0,
        comisionMpPct: 0,
        alicuotaIibbPct: 0,
      })

      expect(res.precioFinalCliente).toBe(50_000)
      expect(res.netoEnBolsillo).toBe(50_000)
      expect(res.costoTotalPct).toBe(0)
    })
  })

  describe("G-06: Saldo Oficios automático en Caja y Mercado Pago", () => {
    it("registrarCobroSaldoTrabajo asienta MovimientoCaja si hay caja abierta", async () => {
      mockPrisma.oficioTrabajo.findFirst
        .mockResolvedValueOnce({
          id: "tr-caja-1",
          empresaId: 9,
          numero: 14,
          titulo: "Instalación Split Inverter",
          montoAcordado: 100_000,
          porcentajeSena: 30,
          senaPagada: true,
          saldoPagado: false,
          estado: "EN_CURSO",
        })
        .mockResolvedValueOnce({
          id: "tr-caja-1",
          empresaId: 9,
          saldoPagado: true,
          medioPagoFinal: "efectivo",
          estado: "FINALIZADO",
        })
      mockPrisma._tx.oficioTrabajo.updateMany.mockResolvedValueOnce({ count: 1 })
      mockPrisma.caja.findFirst.mockResolvedValueOnce({ id: 501 })
      mockPrisma.movimientoCaja.create.mockResolvedValueOnce({ id: 801 })

      const res = await registrarCobroSaldoTrabajo(9, "tr-caja-1", {
        medioPagoFinal: "efectivo",
      })

      expect(res?.saldoPagado).toBe(true)
      expect(mockPrisma.movimientoCaja.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          cajaId: 501,
          tipo: "ingreso",
          monto: 70_000,
          medioPago: "efectivo",
          referencia: "OFICIO_SALDO_tr-caja-1",
        }),
      })
    })

    it("parsea OFICIO_SALDO_* y aplica cobro idempotente desde MP con MovimientoCaja", async () => {
      expect(isOficioSaldoRef("OFICIO_SALDO_abc-123")).toBe(true)
      expect(parseOficioSaldoRef("OFICIO_SALDO_abc-123")).toEqual({ trabajoId: "abc-123" })
      expect(isOficioSaldoRef("OFICIO_SENA_abc-123")).toBe(false)

      mockPrisma.mercadoPagoTransaccion.findUnique.mockResolvedValueOnce({
        id: 55,
        conciliado: false,
        empresaId: 9,
        estado: "approved",
      })
      mockPrisma.oficioTrabajo.findFirst.mockResolvedValueOnce({
        id: "abc-123",
        titulo: "Tablero trifásico",
        saldoPagado: false,
        mpPaymentIdSaldo: null,
        estado: "EN_CURSO",
      })
      mockPrisma._tx.caja.findFirst.mockResolvedValueOnce({ id: 502 })
      mockPrisma._tx.movimientoCaja.create.mockResolvedValueOnce({ id: 902 })

      const res = await aplicarSaldoOficioDesdeMp({
        empresaId: 9,
        transaccionId: 55,
        externalRef: "OFICIO_SALDO_abc-123",
        monto: 70_000,
        mpPaymentId: "pay-999",
      })

      expect(res).toEqual({
        ok: true,
        trabajoId: "abc-123",
        movimientoId: 902,
        saldoPagado: true,
      })
      expect(mockPrisma._tx.oficioTrabajo.updateMany).toHaveBeenCalledWith({
        where: { id: "abc-123", empresaId: 9, saldoPagado: false },
        data: {
          saldoPagado: true,
          mpPaymentIdSaldo: "pay-999",
          estado: "FINALIZADO",
          medioPagoFinal: "mercadopago",
        },
      })

      // Idempotencia si ya está saldoPagado
      mockPrisma.mercadoPagoTransaccion.findUnique.mockResolvedValueOnce({
        id: 56,
        conciliado: false,
        empresaId: 9,
        estado: "approved",
      })
      mockPrisma.oficioTrabajo.findFirst.mockResolvedValueOnce({
        id: "abc-123",
        titulo: "Tablero trifásico",
        saldoPagado: true,
        mpPaymentIdSaldo: "pay-999",
        estado: "FINALIZADO",
      })
      const dup = await aplicarSaldoOficioDesdeMp({
        empresaId: 9,
        transaccionId: 56,
        externalRef: "OFICIO_SALDO_abc-123",
        monto: 70_000,
        mpPaymentId: "pay-1000",
      })
      expect(dup).toEqual({
        ok: true,
        skipped: true,
        reason: "already_paid",
        trabajoId: "abc-123",
        saldoPagado: true,
      })
    })

    it("POST /api/oficios/publico/[token]/pagar-saldo valida estado y crea preferencia MP por saldo restante", async () => {
      mockPrisma.oficioTrabajo.findUnique.mockResolvedValueOnce({
        id: "tr-pub-1",
        empresaId: 9,
        tokenPublico: "tok-1",
        titulo: "Reparación caldera",
        montoAcordado: 100_000,
        porcentajeSena: 30,
        senaPagada: true,
        saldoPagado: true,
      })
      const alreadyPaid = await postPagarSaldo(
        new NextRequest("https://claver.com.ar/api/oficios/publico/tok-1/pagar-saldo", { method: "POST" }),
        { params: Promise.resolve({ token: "tok-1" }) },
      )
      expect(alreadyPaid.status).toBe(409)

      mockPrisma.oficioTrabajo.findUnique.mockResolvedValueOnce({
        id: "tr-pub-1",
        empresaId: 9,
        tokenPublico: "tok-1",
        titulo: "Reparación caldera",
        montoAcordado: 100_000,
        porcentajeSena: 30,
        senaPagada: true,
        saldoPagado: false,
      })
      mockObtenerConfigMP.mockResolvedValueOnce({ activo: true, accessToken: "MP-TOK" })
      mockCrearPreferenciaPago.mockResolvedValueOnce({
        id: "pref-saldo-1",
        initPoint: "https://mp.example/saldo",
      })
      mockPrisma.oficioTrabajo.update.mockResolvedValueOnce({})

      const okRes = await postPagarSaldo(
        new NextRequest("https://claver.com.ar/api/oficios/publico/tok-1/pagar-saldo", { method: "POST" }),
        { params: Promise.resolve({ token: "tok-1" }) },
      )
      expect(okRes.status).toBe(200)
      const json = await okRes.json()
      expect(json.data.montoSaldo).toBe(70_000)
      expect(json.data.initPoint).toBe("https://mp.example/saldo")
      expect(mockCrearPreferenciaPago).toHaveBeenCalledWith(
        expect.objectContaining({
          monto: 70_000,
          externalReference: "OFICIO_SALDO_tr-pub-1",
        }),
      )
    })
  })

  describe("Sitemap actualizado con herramientas imán", () => {
    it("incluye /tasar y /calcular-precio", () => {
      const urls = sitemap().map((e) => e.url)
      expect(urls.some((u) => u.endsWith("/tasar"))).toBe(true)
      expect(urls.some((u) => u.endsWith("/calcular-precio"))).toBe(true)
    })
  })
})
