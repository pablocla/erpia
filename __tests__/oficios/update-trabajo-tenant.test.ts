/**
 * P0 multi-tenant:
 *  - updateTrabajo actualiza por {id, empresaId} (A no puede modificar trabajo de B) y no permite
 *    setear senaPagada a mano (solo el flujo MP en lib/oficios/aplicar-sena-mp.ts).
 *  - PUT /api/oficios/trabajos/[id]: 404 si el trabajo no es de la empresa.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import { updateTrabajo } from "@/lib/oficios/oficios-service"
import { prisma } from "@/lib/prisma"

vi.mock("@/lib/prisma", () => ({
  prisma: {
    oficioTrabajo: {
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
import { PUT } from "@/app/api/oficios/trabajos/[id]/route"

const EMPRESA_A = 1
const EMPRESA_B = 2

beforeEach(() => {
  vi.clearAllMocks()
})

describe("updateTrabajo — aislamiento tenant", () => {
  it("empresa A no puede modificar un trabajo de empresa B: updateMany con {id, empresaId} y devuelve null", async () => {
    vi.mocked(prisma.oficioTrabajo.updateMany).mockResolvedValueOnce({ count: 0 })

    const res = await updateTrabajo(EMPRESA_A, "trabajo-de-b", { titulo: "Hackeado" })

    expect(res).toBeNull()
    expect(prisma.oficioTrabajo.updateMany).toHaveBeenCalledWith({
      where: { id: "trabajo-de-b", empresaId: EMPRESA_A },
      data: expect.objectContaining({ titulo: "Hackeado" }),
    })
    expect(prisma.oficioTrabajo.update).not.toHaveBeenCalled()
    expect(prisma.oficioTrabajo.findFirst).not.toHaveBeenCalled()
  })

  it("camino feliz: actualiza y relee el trabajo filtrando por empresa", async () => {
    vi.mocked(prisma.oficioTrabajo.updateMany).mockResolvedValueOnce({ count: 1 })
    vi.mocked(prisma.oficioTrabajo.findFirst).mockResolvedValueOnce({
      id: "t-a",
      empresaId: EMPRESA_A,
      titulo: "Nuevo título",
    } as never)

    const res = await updateTrabajo(EMPRESA_A, "t-a", { titulo: "Nuevo título", estado: "EN_CURSO" as never })

    expect(res).toMatchObject({ id: "t-a", empresaId: EMPRESA_A })
    expect(prisma.oficioTrabajo.updateMany).toHaveBeenCalledWith({
      where: { id: "t-a", empresaId: EMPRESA_A },
      data: expect.objectContaining({ titulo: "Nuevo título", estado: "EN_CURSO" }),
    })
    expect(prisma.oficioTrabajo.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "t-a", empresaId: EMPRESA_A } }),
    )
  })

  it("ignora senaPagada si viene en el body del update manual", async () => {
    vi.mocked(prisma.oficioTrabajo.updateMany).mockResolvedValueOnce({ count: 1 })
    vi.mocked(prisma.oficioTrabajo.findFirst).mockResolvedValueOnce({ id: "t-a" } as never)

    await updateTrabajo(EMPRESA_A, "t-a", { titulo: "x", senaPagada: true } as never)

    const arg = vi.mocked(prisma.oficioTrabajo.updateMany).mock.calls[0][0] as { data: Record<string, unknown> }
    expect(arg.data).not.toHaveProperty("senaPagada")
  })
})

describe("PUT /api/oficios/trabajos/[id] — aislamiento tenant", () => {
  const put = (body: unknown) =>
    new NextRequest("http://test.local/api/oficios/trabajos/trabajo-de-b", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })

  it("devuelve 404 si el trabajo pertenece a otra empresa", async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      ok: true,
      auth: { userId: 1, email: "a@test.local", rol: "administrador", empresaId: EMPRESA_A },
    } as never)
    vi.mocked(prisma.oficioTrabajo.updateMany).mockResolvedValueOnce({ count: 0 })

    const res = await PUT(put({ titulo: "Hackeado" }), { params: Promise.resolve({ id: "trabajo-de-b" }) })

    expect(res.status).toBe(404)
    expect(prisma.oficioTrabajo.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "trabajo-de-b", empresaId: EMPRESA_A } }),
    )
  })

  it("devuelve 200 con el trabajo actualizado cuando es de la empresa", async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      ok: true,
      auth: { userId: 2, email: "b@test.local", rol: "administrador", empresaId: EMPRESA_B },
    } as never)
    vi.mocked(prisma.oficioTrabajo.updateMany).mockResolvedValueOnce({ count: 1 })
    vi.mocked(prisma.oficioTrabajo.findFirst).mockResolvedValueOnce({ id: "t-b", empresaId: EMPRESA_B } as never)

    const res = await PUT(put({ titulo: "ok" }), { params: Promise.resolve({ id: "t-b" }) })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.ok).toBe(true)
    expect(json.data).toMatchObject({ id: "t-b", empresaId: EMPRESA_B })
  })
})