import { describe, it, expect, vi, beforeEach } from "vitest"
import { mockPrismaClient } from "../setup"
import { membresiasService, vistaCuota } from "@/lib/membresias/membresias-service"

const m = mockPrismaClient as any

beforeEach(() => {
  vi.clearAllMocks()
  m.$transaction.mockImplementation(async (fn: any) => fn(m))
})

describe("vistaCuota", () => {
  it("cuota vencida sin pagos exige el precio del plan", () => {
    const view = vistaCuota({
      estado: "activa",
      fechaFin: "2020-01-01",
      precio: 15000,
      pagado: 0,
    })
    expect(view).toEqual({ estado: "vencida", saldoDeuda: 15000 })
  })

  it("pago parcial deja saldo y no la marca al día", () => {
    const view = vistaCuota({
      estado: "parcial",
      fechaFin: "2020-01-01",
      precio: 15000,
      pagado: 5000,
    })
    expect(view).toEqual({ estado: "parcial", saldoDeuda: 10000 })
  })

  it("vencimiento futuro sin pagos parciales está al día", () => {
    const view = vistaCuota({
      estado: "activa",
      fechaFin: "2099-01-01",
      precio: 15000,
      pagado: 0,
    })
    expect(view).toEqual({ estado: "activa", saldoDeuda: 0 })
  })
})

describe("cobrarCuota", () => {
  const membresia = {
    id: 4,
    estado: "vencida",
    fechaFin: new Date("2020-01-15T00:00:00.000Z"),
    plan: { id: 1, nombre: "Mensual", precio: 10000, duracionDias: 30 },
    cliente: { id: 8, nombre: "Ana" },
  }

  beforeEach(() => {
    m.membresia.findFirst.mockResolvedValue(membresia)
    m.movimientoCaja.findMany.mockResolvedValue([])
    m.caja.findFirst.mockResolvedValue({ id: 3, estado: "abierta" })
    m.featureEmpresa.findUnique.mockResolvedValue(null)
    m.movimientoCaja.create.mockResolvedValue({ id: 77 })
    m.membresia.update.mockImplementation(async ({ data }: any) => ({ ...membresia, ...data }))
  })

  it("pago total mueve caja y renueva el vencimiento", async () => {
    const res = await membresiasService.cobrarCuota(1, 4, { monto: 10000, medio: "efectivo" })

    expect(res.alDia).toBe(true)
    expect(res.saldoDeuda).toBe(0)
    expect(m.movimientoCaja.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          cajaId: 3,
          tipo: "ingreso",
          monto: 10000,
          medioPago: "efectivo",
          referencia: "MEMBRESIA_4|2020-01-15",
        }),
      }),
    )
    expect(m.membresia.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ estado: "activa" }),
      }),
    )
  })

  it("pago parcial no renueva la fecha", async () => {
    const res = await membresiasService.cobrarCuota(1, 4, { monto: 4000, medio: "transferencia" })

    expect(res.alDia).toBe(false)
    expect(res.saldoDeuda).toBe(6000)
    expect(m.membresia.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { estado: "parcial" },
      }),
    )
  })

  it("sin caja abierta no registra el cobro", async () => {
    m.caja.findFirst.mockResolvedValue(null)

    await expect(
      membresiasService.cobrarCuota(1, 4, { monto: 10000, medio: "efectivo" }),
    ).rejects.toThrow(/caja abierta/i)
    expect(m.movimientoCaja.create).not.toHaveBeenCalled()
  })

  it("membresía de otra empresa no se cobra", async () => {
    m.membresia.findFirst.mockResolvedValue(null)

    await expect(
      membresiasService.cobrarCuota(1, 4, { monto: 10000, medio: "efectivo" }),
    ).rejects.toMatchObject({ status: 404 })
    expect(m.movimientoCaja.create).not.toHaveBeenCalled()
  })
})
