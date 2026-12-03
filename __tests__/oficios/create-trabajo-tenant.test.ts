/**
 * Lote 2 — P0 multi-tenant en oficios:
 *  - createTrabajo valida que clienteId sea de la empresa (404, sin crear).
 *  - UpdateTrabajoDTO ya no acepta saldoPagado / medioPagoFinal / clienteId: el update manual los ignora.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import { createTrabajo, updateTrabajo, OficioClienteNoEncontradoError } from "@/lib/oficios/oficios-service"
import { prisma } from "@/lib/prisma"

vi.mock("@/lib/prisma", () => ({
  prisma: {
    cliente: { findFirst: vi.fn() },
    oficioTrabajo: {
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
  },
}))

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { POST } from "@/app/api/oficios/trabajos/route"

const EMPRESA_A = 1
const dto = { tipoOficio: "PLOMERIA_GAS" as const, titulo: "Termotanque", clienteId: 55 }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.oficioTrabajo.create).mockResolvedValue({ id: "t-1", empresaId: EMPRESA_A } as never)
})

describe("createTrabajo — cliente de la empresa", () => {
  it("camino feliz: cliente propio → crea el trabajo", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce({ id: 55 } as never)

    const res = await createTrabajo(EMPRESA_A, dto)

    expect(res).toMatchObject({ id: "t-1" })
    expect(prisma.cliente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 55, empresaId: EMPRESA_A } }),
    )
    expect(prisma.oficioTrabajo.create).toHaveBeenCalledTimes(1)
  })

  it("sin clienteId: no consulta clientes y crea el trabajo", async () => {
    await createTrabajo(EMPRESA_A, { tipoOficio: "PLOMERIA_GAS", titulo: "Sin cliente" })

    expect(prisma.cliente.findFirst).not.toHaveBeenCalled()
    expect(prisma.oficioTrabajo.create).toHaveBeenCalledTimes(1)
  })

  it("cross-tenant: cliente de otra empresa → error 404 y no crea nada", async () => {
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce(null)

    await expect(createTrabajo(EMPRESA_A, dto)).rejects.toBeInstanceOf(OficioClienteNoEncontradoError)
    expect(prisma.oficioTrabajo.create).not.toHaveBeenCalled()
  })

  it("POST /api/oficios/trabajos: 404 si el cliente es de otra empresa", async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      ok: true,
      auth: { userId: 1, email: "a@test.local", rol: "administrador", empresaId: EMPRESA_A },
    } as never)
    vi.mocked(prisma.cliente.findFirst).mockResolvedValueOnce(null)

    const res = await POST(
      new NextRequest("http://test.local/api/oficios/trabajos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dto),
      }),
    )

    expect(res.status).toBe(404)
    expect(prisma.oficioTrabajo.create).not.toHaveBeenCalled()
  })
})

describe("updateTrabajo — campos de cobro fuera del DTO manual", () => {
  it("ignora saldoPagado, medioPagoFinal y clienteId si vienen en el body", async () => {
    vi.mocked(prisma.oficioTrabajo.updateMany).mockResolvedValueOnce({ count: 1 })
    vi.mocked(prisma.oficioTrabajo.findFirst).mockResolvedValueOnce({ id: "t-a" } as never)

    await updateTrabajo(EMPRESA_A, "t-a", {
      titulo: "x",
      saldoPagado: true,
      medioPagoFinal: "efectivo",
      clienteId: 999,
    } as never)

    const arg = vi.mocked(prisma.oficioTrabajo.updateMany).mock.calls[0][0] as { data: Record<string, unknown> }
    expect(arg.data).not.toHaveProperty("saldoPagado")
    expect(arg.data).not.toHaveProperty("medioPagoFinal")
    expect(arg.data).not.toHaveProperty("clienteId")
    expect(arg.data).toMatchObject({ titulo: "x" })
  })
})