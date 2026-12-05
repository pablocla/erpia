import { beforeEach, describe, expect, it, vi } from "vitest"

const mockPrisma = vi.hoisted(() => ({
  cliente: { findFirst: vi.fn() },
  nicheMovimiento: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}))

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }))

import {
  buildSocioQuickMessages,
  ongReprocannService,
  evaluarEstadoLegalSocio,
} from "@/lib/ong-reprocann/ong-reprocann-service"

describe("OngReprocannService", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("evaluarEstadoLegalSocio clasifica vigente, por_vencer, vencido y sin_reprocann", () => {
    const hoy = new Date("2026-12-04T00:00:00.000Z")

    const vigente = evaluarEstadoLegalSocio(
      {
        reprocannCodigo: "REP-100",
        reprocannVencimiento: "2027-06-01",
        dniVerificado: true,
        consentimientoFirmado: true,
        actaIngresoFirmada: true,
      },
      hoy,
    )
    expect(vigente.reprocannEstado).toBe("vigente")
    expect(vigente.completitudLegalPct).toBe(100)
    expect(vigente.faltantesLegales).toEqual([])

    const porVencer = evaluarEstadoLegalSocio(
      {
        reprocannCodigo: "REP-101",
        reprocannVencimiento: "2026-12-20",
        dniVerificado: true,
      },
      hoy,
    )
    expect(porVencer.reprocannEstado).toBe("por_vencer")
    expect(porVencer.diasRestantes).toBe(16)

    const vencido = evaluarEstadoLegalSocio(
      {
        reprocannCodigo: "REP-102",
        reprocannVencimiento: "2026-11-01",
      },
      hoy,
    )
    expect(vencido.reprocannEstado).toBe("vencido")

    const sin = evaluarEstadoLegalSocio({}, hoy)
    expect(sin.reprocannEstado).toBe("sin_reprocann")
    expect(sin.completitudLegalPct).toBe(0)
  })

  it("buildSocioQuickMessages arma 4 links wa.me cuando hay teléfono y null si falta", () => {
    const ok = buildSocioQuickMessages({
      nombre: "Lucía",
      telefono: "3415551234",
      clubNombre: "Asociación Verde",
      cupoDisponibleGr: 25,
      montoCuota: 35000,
    })
    expect(ok.cuota).toContain("https://wa.me/5493415551234?text=")
    expect(ok.reprocann).toContain("REPROCANN")
    expect(ok.dispensa).toContain("25g")
    expect(ok.general).toContain("Asociaci%C3%B3n")

    const sinTel = buildSocioQuickMessages({ nombre: "Sin Tel", telefono: null })
    expect(sinTel.cuota).toBeNull()
    expect(sinTel.reprocann).toBeNull()
  })

  it("upsertLegajoSocio rechaza cliente de otra empresa (aislamiento tenant)", async () => {
    mockPrisma.cliente.findFirst.mockResolvedValue(null)

    await expect(
      ongReprocannService.upsertLegajoSocio(1, {
        clienteId: 999,
        reprocannCodigo: "REP-999",
      }),
    ).rejects.toThrow("Socio no encontrado")

    expect(mockPrisma.nicheMovimiento.create).not.toHaveBeenCalled()
    expect(mockPrisma.nicheMovimiento.update).not.toHaveBeenCalled()
  })

  it("registrarDispensa bloquea si REPROCANN está vencido", async () => {
    mockPrisma.cliente.findFirst.mockResolvedValue({ id: 5, nombre: "Juan" })
    mockPrisma.nicheMovimiento.findFirst.mockResolvedValue({
      id: 10,
      metadata: {
        reprocannCodigo: "REP-1",
        reprocannVencimiento: "2020-01-01",
        cupoMensualGr: 40,
      },
    })
    mockPrisma.nicheMovimiento.findMany.mockResolvedValue([])

    await expect(
      ongReprocannService.registrarDispensa(1, {
        clienteId: 5,
        gramos: 10,
        cepa: "CBD Charlotte",
      }),
    ).rejects.toThrow("REPROCANN del socio está vencido")
    expect(mockPrisma.nicheMovimiento.create).not.toHaveBeenCalled()
  })

  it("registrarDispensa bloquea si supera el cupo mensual y permite cuando está dentro del cupo", async () => {
    mockPrisma.cliente.findFirst.mockResolvedValue({ id: 5, nombre: "Juan" })
    mockPrisma.nicheMovimiento.findFirst.mockResolvedValue({
      id: 10,
      metadata: {
        reprocannCodigo: "REP-1",
        reprocannVencimiento: "2029-01-01",
        cupoMensualGr: 40,
      },
    })
    mockPrisma.nicheMovimiento.findMany.mockResolvedValue([{ metadata: { gramos: 35 } }])

    await expect(
      ongReprocannService.registrarDispensa(1, {
        clienteId: 5,
        gramos: 10,
        cepa: "CBD Charlotte",
      }),
    ).rejects.toThrow("Supera el cupo mensual")

    mockPrisma.nicheMovimiento.create.mockResolvedValue({ id: 77 })
    const ok = await ongReprocannService.registrarDispensa(1, {
      clienteId: 5,
      gramos: 5,
      cepa: "CBD Charlotte",
      aporteArs: 25000,
    })
    expect(ok.id).toBe(77)
    expect(ok.consumidoMesGr).toBe(40)
    expect(ok.cupoDisponibleGr).toBe(0)
  })
})
