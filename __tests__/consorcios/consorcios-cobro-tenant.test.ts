import { describe, it, expect, vi, beforeEach } from "vitest"

const m = vi.hoisted(() => ({
  prisma: {
    consorcioExpensa: { findFirst: vi.fn(), update: vi.fn() },
    cliente: { findFirst: vi.fn() },
    cuentaCobrar: { findFirst: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(async (fn: any) => fn({ consorcioExpensa: { update: vi.fn() }, unidadFuncional: { update: vi.fn() } })),
  },
  registrarCobro: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({ prisma: m.prisma }))
vi.mock("@/lib/cobros/cobros-service", () => ({ cobrosService: { registrarCobro: m.registrarCobro } }))

import { cobrarExpensa } from "@/lib/consorcios/consorcios-cobro-service"
import { TenantViolationError } from "@/lib/auth/tenant-validate"

const expensa = {
  id: 5, estado: "pendiente", montoTotal: 1000, facturaId: 70, periodo: "2026-12", fechaVencimiento: new Date(), unidadId: 9,
  unidad: { residenteId: 33, numero: "1A", consorcio: { nombre: "Edificio" } },
}

beforeEach(() => {
  vi.clearAllMocks()
  m.prisma.consorcioExpensa.findFirst.mockResolvedValue(expensa)
  m.prisma.cuentaCobrar.findFirst.mockResolvedValue({ id: 88 })
  m.registrarCobro.mockResolvedValue({ reciboId: 1, reciboNumero: "REC-1" })
})

describe("cobrarExpensa — tenant", () => {
  it("residente que no es cliente de la empresa → error, sin crear CxC ni cobrar (antes se creaba una CxC a nombre de un cliente ajeno)", async () => {
    m.prisma.cliente.findFirst.mockResolvedValue(null)
    m.prisma.cuentaCobrar.findFirst.mockResolvedValue(null)
    const r = await cobrarExpensa(10, 5)
    expect(r).toEqual({ ok: false, error: "Residente no encontrado" })
    expect(m.prisma.cliente.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 33, empresaId: 10 } }))
    expect(m.prisma.cuentaCobrar.create).not.toHaveBeenCalled()
    expect(m.registrarCobro).not.toHaveBeenCalled()
  })

  it("si el servicio de cobros responde 'no encontrada' (TenantViolation) devuelve ok:false", async () => {
    m.prisma.cliente.findFirst.mockResolvedValue({ id: 33 })
    m.registrarCobro.mockRejectedValue(new TenantViolationError("CuentaCobrar 88 no encontrada"))
    expect(await cobrarExpensa(10, 5)).toEqual({ ok: false, error: "CuentaCobrar 88 no encontrada" })
  })

  it("camino feliz", async () => {
    m.prisma.cliente.findFirst.mockResolvedValue({ id: 33 })
    expect(await cobrarExpensa(10, 5)).toMatchObject({ ok: true, reciboId: 1, expensaId: 5 })
    expect(m.registrarCobro).toHaveBeenCalledWith(expect.objectContaining({ empresaId: 10, clienteId: 33 }))
  })
})
