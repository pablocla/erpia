/**
 * Lote 2 — historiaClinicaService.actualizarPaciente: lista blanca en runtime (también vía el reexport de veterinaria).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { mockPrismaClient } from "../setup"
import {
  historiaClinicaService,
  PacienteDatosInvalidosError,
} from "@/lib/historia-clinica/historia-clinica-service"
import { VeterinariaService } from "@/lib/veterinaria/veterinaria-service"

const m = mockPrismaClient as any

beforeEach(() => {
  vi.clearAllMocks()
  m.paciente.update.mockImplementation(async ({ data }: any) => ({ id: 21, ...data }))
})

describe("historiaClinicaService.actualizarPaciente — lista blanca runtime", () => {
  it("camino feliz: escribe solo los campos permitidos", async () => {
    await historiaClinicaService.actualizarPaciente(21, { nombre: "Firulais", peso: 10 })

    expect(m.paciente.update).toHaveBeenCalledWith({ where: { id: 21 }, data: { nombre: "Firulais", peso: 10 } })
  })

  it("rechaza clienteId (mover paciente a otro cliente/empresa) → 400 sin escribir", async () => {
    await expect(
      historiaClinicaService.actualizarPaciente(21, { nombre: "x", clienteId: 999 } as never),
    ).rejects.toBeInstanceOf(PacienteDatosInvalidosError)
    expect(m.paciente.update).not.toHaveBeenCalled()
  })

  it("rechaza relaciones anidadas (cliente.connect / consultas) → 400 sin escribir", async () => {
    await expect(
      historiaClinicaService.actualizarPaciente(21, { cliente: { connect: { id: 999 } } } as never),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      historiaClinicaService.actualizarPaciente(21, { consultas: { create: [] } } as never),
    ).rejects.toMatchObject({ status: 400 })
    expect(m.paciente.update).not.toHaveBeenCalled()
  })

  it("el reexport de VeterinariaService aplica la misma lista blanca", async () => {
    const vet = new VeterinariaService()

    await expect(vet.actualizarPaciente(21, { clienteId: 999 } as never)).rejects.toBeInstanceOf(
      PacienteDatosInvalidosError,
    )
    expect(m.paciente.update).not.toHaveBeenCalled()

    await vet.actualizarPaciente(21, { notas: "ok" })
    expect(m.paciente.update).toHaveBeenCalledWith({ where: { id: 21 }, data: { notas: "ok" } })
  })
})