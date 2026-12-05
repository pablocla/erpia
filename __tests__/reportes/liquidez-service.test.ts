import { beforeEach, describe, expect, it, vi } from "vitest"

const mockPrisma = vi.hoisted(() => ({
  cuentaCobrar: { findMany: vi.fn() },
  cuentaPagar: { findMany: vi.fn() },
  caja: { findMany: vi.fn() },
  cheque: { findMany: vi.fn() },
  movimientoCaja: { findMany: vi.fn() },
}))

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }))

import {
  clasificarAgingBucket,
  clasificarCategoriaEFE,
  liquidezService,
} from "@/lib/reportes/liquidez-service"

describe("LiquidezService — Aging, Cash Flow y EFE", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("clasificarAgingBucket asigna los 5 tramos correctamente", () => {
    const corte = new Date("2026-12-04T00:00:00.000Z")
    expect(clasificarAgingBucket(new Date("2026-12-10T00:00:00.000Z"), corte).bucket).toBe("al_dia")
    expect(clasificarAgingBucket(new Date("2026-11-20T00:00:00.000Z"), corte).bucket).toBe("d1_30")
    expect(clasificarAgingBucket(new Date("2026-10-20T00:00:00.000Z"), corte).bucket).toBe("d31_60")
    expect(clasificarAgingBucket(new Date("2026-09-20T00:00:00.000Z"), corte).bucket).toBe("d61_90")
    expect(clasificarAgingBucket(new Date("2026-08-01T00:00:00.000Z"), corte).bucket).toBe("d90_mas")
  })

  it("getAgingCuentas calcula totales, vencidos, posicionNeta y links WhatsApp por empresaId", async () => {
    const corte = new Date("2026-12-04T00:00:00.000Z")
    mockPrisma.cuentaCobrar.findMany.mockResolvedValue([
      {
        id: 1,
        numeroCuota: 1,
        saldo: 50000,
        fechaVencimiento: new Date("2026-11-10T00:00:00.000Z"),
        observaciones: null,
        cliente: { id: 10, nombre: "Ferretería Sur", telefono: "3415551111" },
        factura: { tipo: "B", numero: 120 },
      },
      {
        id: 2,
        numeroCuota: 1,
        saldo: 20000,
        fechaVencimiento: new Date("2026-12-20T00:00:00.000Z"),
        observaciones: "Saldo pedido",
        cliente: { id: 11, nombre: "Cliente Al Día", telefono: null },
        factura: null,
      },
    ])
    mockPrisma.cuentaPagar.findMany.mockResolvedValue([
      {
        id: 3,
        numeroCuota: 1,
        saldo: 30000,
        fechaVencimiento: new Date("2026-10-01T00:00:00.000Z"),
        observaciones: null,
        proveedor: { id: 20, nombre: "Distribuidora Norte", telefono: null },
        compra: { tipo: "A", numero: "0001-000045" },
      },
    ])

    const res = await liquidezService.getAgingCuentas(7, corte)
    expect(mockPrisma.cuentaCobrar.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ cliente: { empresaId: 7 } }),
      }),
    )
    expect(res.cobrar.total).toBe(70000)
    expect(res.cobrar.totalVencido).toBe(50000)
    expect(res.pagar.total).toBe(30000)
    expect(res.posicionNeta).toBe(40000)
    expect(res.cobrar.detalle[0].whatsappUrl).toContain("https://wa.me/5493415551111?text=")
  })

  it("getCashFlowProyectado detecta déficit a 30/60/90 días", async () => {
    const base = new Date("2026-12-04T00:00:00.000Z")
    mockPrisma.caja.findMany.mockResolvedValue([
      {
        saldoInicial: 10000,
        movimientos: [{ tipo: "ingreso", monto: 5000 }],
      },
    ])
    mockPrisma.cuentaCobrar.findMany.mockResolvedValue([
      { saldo: 20000, fechaVencimiento: new Date("2026-12-15T00:00:00.000Z") },
    ])
    mockPrisma.cuentaPagar.findMany.mockResolvedValue([
      { saldo: 50000, fechaVencimiento: new Date("2026-12-20T00:00:00.000Z") },
    ])
    mockPrisma.cheque.findMany.mockResolvedValue([
      { tipoCheque: "propio", monto: 10000, fechaVencimiento: new Date("2027-01-15T00:00:00.000Z") },
    ])

    const res = await liquidezService.getCashFlowProyectado(7, base)
    expect(res.saldoActualCaja).toBe(15000)
    expect(res.horizontes[0].saldoProyectado).toBe(-15000)
    expect(res.horizontes[0].alertaDeficit).toBe(true)
    expect(res.horizontes[1].saldoProyectado).toBe(-25000)
    expect(res.tieneAlertaDeficit).toBe(true)
  })

  it("getEstadoFlujoEfectivo agrupa actividades operativas, inversión y financiación", async () => {
    expect(clasificarCategoriaEFE("Compra maquinaria industrial")).toBe("inversion")
    expect(clasificarCategoriaEFE("Cuota préstamo bancario")).toBe("financiacion")
    expect(clasificarCategoriaEFE("Venta mostrador POS")).toBe("operativas")

    mockPrisma.movimientoCaja.findMany
      .mockResolvedValueOnce([{ tipo: "ingreso", monto: 100000 }])
      .mockResolvedValueOnce([
        { tipo: "ingreso", monto: 80000, concepto: "Cobro factura B-12" },
        { tipo: "egreso", monto: 30000, concepto: "Pago proveedor insumos" },
        { tipo: "egreso", monto: 20000, concepto: "Compra equipamiento" },
        { tipo: "ingreso", monto: 50000, concepto: "Aporte socios capital" },
      ])

    const res = await liquidezService.getEstadoFlujoEfectivo(
      7,
      new Date("2026-12-01T00:00:00.000Z"),
      new Date("2026-12-31T23:59:59.000Z"),
    )
    expect(res.saldoInicial).toBe(100000)
    expect(res.operativas.neto).toBe(50000)
    expect(res.inversion.neto).toBe(-20000)
    expect(res.financiacion.neto).toBe(50000)
    expect(res.variacionNeta).toBe(80000)
    expect(res.saldoFinal).toBe(180000)
  })
})
