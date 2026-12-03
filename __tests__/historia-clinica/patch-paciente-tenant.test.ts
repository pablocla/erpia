/**
 * P0: PATCH /api/historia-clinica/[id]
 *  - El paciente debe pertenecer a la empresa de la sesión (vía cliente.empresaId) → 404.
 *  - Lista blanca de campos: clienteId, id, consultas y relaciones → 400, sin escribir.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { PATCH } from "@/app/api/historia-clinica/[id]/route"

const m = mockPrismaClient as any
const EMPRESA_A = 7
const EMPRESA_B = 8

const patch = (body: unknown, raw?: string) =>
  new NextRequest("http://test.local/api/historia-clinica/21", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: raw ?? JSON.stringify(body),
  })
const props = (id = "21") => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  m.paciente = m.paciente ?? { findFirst: vi.fn(), update: vi.fn() }
  vi.mocked(getAuthContext).mockResolvedValue({
    ok: true,
    auth: { userId: 1, email: "a@test.local", rol: "administrador", empresaId: EMPRESA_A },
  } as never)
  m.paciente.findFirst.mockResolvedValue({ id: 21 })
  m.paciente.update.mockImplementation(async ({ data }: any) => ({ id: 21, ...data }))
})

describe("PATCH /api/historia-clinica/[id]", () => {
  it("camino feliz: actualiza solo campos permitidos de un paciente propio", async () => {
    const res = await PATCH(patch({ nombre: "Firulais", peso: 12.5 }), props())

    expect(res.status).toBe(200)
    expect(m.paciente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 21, cliente: { empresaId: EMPRESA_A } } }),
    )
    expect(m.paciente.update).toHaveBeenCalledWith({
      where: { id: 21 },
      data: { nombre: "Firulais", peso: 12.5 },
    })
  })

  it("cross-tenant: empresa A no puede editar un paciente de empresa B → 404 sin escribir", async () => {
    m.paciente.findFirst.mockResolvedValueOnce(null)

    const res = await PATCH(patch({ nombre: "Hackeado" }), props())

    expect(res.status).toBe(404)
    expect(m.paciente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 21, cliente: { empresaId: EMPRESA_A } } }),
    )
    expect(m.paciente.update).not.toHaveBeenCalled()
  })

  it("cross-tenant en sentido inverso: la sesión de B filtra por empresaId B", async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      ok: true,
      auth: { userId: 2, email: "b@test.local", rol: "administrador", empresaId: EMPRESA_B },
    } as never)
    m.paciente.findFirst.mockResolvedValueOnce(null)

    const res = await PATCH(patch({ notas: "x" }), props())

    expect(res.status).toBe(404)
    expect(m.paciente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 21, cliente: { empresaId: EMPRESA_B } } }),
    )
    expect(m.paciente.update).not.toHaveBeenCalled()
  })

  it("rechaza clienteId en el body (mover paciente a otro cliente/empresa) → 400 sin escribir", async () => {
    const res = await PATCH(patch({ nombre: "ok", clienteId: 999 }), props())

    expect(res.status).toBe(400)
    expect(m.paciente.update).not.toHaveBeenCalled()
  })

  it("rechaza relaciones anidadas (cliente.connect / consultas) → 400 sin escribir", async () => {
    const r1 = await PATCH(patch({ cliente: { connect: { id: 999 } } }), props())
    const r2 = await PATCH(patch({ consultas: { create: [{ motivo: "x" }] } }), props())

    expect(r1.status).toBe(400)
    expect(r2.status).toBe(400)
    expect(m.paciente.update).not.toHaveBeenCalled()
  })

  it("400 si el body no es JSON válido o el tipo de un campo es incorrecto", async () => {
    const r1 = await PATCH(patch(null, "{no-json"), props())
    const r2 = await PATCH(patch({ peso: "mucho" }), props())

    expect(r1.status).toBe(400)
    expect(r2.status).toBe(400)
    expect(m.paciente.update).not.toHaveBeenCalled()
  })
})