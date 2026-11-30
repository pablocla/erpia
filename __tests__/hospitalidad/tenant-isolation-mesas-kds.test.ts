/**
 * DoD M1: PATCH /api/hospitalidad/mesas y PATCH /api/hospitalidad/kds filtran el id del body
 * por la empresa de la sesión (404 si es de otra empresa, sin update).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { PATCH as patchMesa } from "@/app/api/hospitalidad/mesas/route"
import { PATCH as patchKds } from "@/app/api/hospitalidad/kds/route"

const json = (url: string, body: unknown) =>
  new NextRequest(`http://test.local${url}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getAuthContext).mockResolvedValue({
    ok: true,
    auth: { userId: 1, email: "a@test.local", rol: "administrador", empresaId: 7 },
  } as never)
})

describe("PATCH /api/hospitalidad/mesas", () => {
  it("mesa de otra empresa → 404 y no actualiza", async () => {
    mockPrismaClient.mesa.findFirst.mockResolvedValue(null)
    const res = await patchMesa(json("/api/hospitalidad/mesas", { mesaId: 999, estado: "libre" }))
    expect(res.status).toBe(404)
    expect(mockPrismaClient.mesa.findFirst.mock.calls[0][0].where).toEqual({ id: 999, salon: { empresaId: 7 } })
    expect(mockPrismaClient.mesa.update).not.toHaveBeenCalled()
  })

  it("mesa propia → actualiza", async () => {
    mockPrismaClient.mesa.findFirst.mockResolvedValue({ id: 31 })
    mockPrismaClient.mesa.update.mockResolvedValue({ id: 31, estado: "libre" })
    const res = await patchMesa(json("/api/hospitalidad/mesas", { mesaId: 31, estado: "libre" }))
    expect(res.status).toBe(200)
    expect(mockPrismaClient.mesa.update).toHaveBeenCalledWith({ where: { id: 31 }, data: { estado: "libre" } })
  })
})

describe("PATCH /api/hospitalidad/mesas — body inválido", () => {
  it("estado fuera del enum → 400 (no 500) y no consulta ni actualiza", async () => {
    const res = await patchMesa(json("/api/hospitalidad/mesas", { mesaId: 31, estado: "rota" }))
    expect(res.status).toBe(400)
    expect(mockPrismaClient.mesa.findFirst).not.toHaveBeenCalled()
    expect(mockPrismaClient.mesa.update).not.toHaveBeenCalled()
  })

  it("mesaId faltante o JSON roto → 400", async () => {
    expect((await patchMesa(json("/api/hospitalidad/mesas", { estado: "libre" }))).status).toBe(400)
    const roto = new NextRequest("http://test.local/api/hospitalidad/mesas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{no-json",
    })
    expect((await patchMesa(roto)).status).toBe(400)
  })
})

describe("PATCH /api/hospitalidad/kds", () => {
  it("línea de otra empresa → 404 y no actualiza", async () => {
    mockPrismaClient.lineaComanda.findFirst.mockResolvedValue(null)
    const res = await patchKds(json("/api/hospitalidad/kds", { lineaId: 555 }))
    expect(res.status).toBe(404)
    expect(mockPrismaClient.lineaComanda.findFirst.mock.calls[0][0].where).toEqual({
      id: 555,
      comanda: { mesa: { salon: { empresaId: 7 } } },
    })
    expect(mockPrismaClient.lineaComanda.update).not.toHaveBeenCalled()
  })

  it("línea propia → marca lista", async () => {
    mockPrismaClient.lineaComanda.findFirst.mockResolvedValue({ id: 5 })
    mockPrismaClient.lineaComanda.update.mockResolvedValue({
      id: 5,
      estado: "lista",
      comandaId: 9,
      comanda: { id: 9, lineas: [{ estado: "lista" }, { estado: "pendiente" }] },
    })
    const res = await patchKds(json("/api/hospitalidad/kds", { lineaId: 5 }))
    expect(res.status).toBe(200)
    expect(mockPrismaClient.lineaComanda.update.mock.calls[0][0].where).toEqual({ id: 5 })
  })
})
