/**
 * PIN de cajero del POS — hash bcrypt, migración en caliente y rate limit (5 fallos / 15 min).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import bcrypt from "bcryptjs"
import { NextRequest, NextResponse } from "next/server"

vi.mock("@/lib/auth/empresa-guard", () => ({
  /** El test indica empresa y usuario de la sesión con headers (sin header → 401). */
  getAuthContext: vi.fn(async (req: NextRequest) => {
    const e = req.headers.get("x-test-empresa")
    const u = req.headers.get("x-test-user") ?? "100"
    if (!e) return { ok: false, response: NextResponse.json({ error: "No autorizado" }, { status: 401 }) }
    return { ok: true, auth: { userId: Number(u), email: "s@t", rol: "cajero", empresaId: Number(e) } }
  }),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

vi.mock("@/lib/auth/auth-service", () => ({
  AuthService: class {
    async generarToken(p: Record<string, unknown>) {
      return `tok.${p.userId}.${p.empresaId}`
    }
  },
}))

import { mockPrismaClient } from "../setup"
import { POST } from "@/app/api/pos/auth/pin/route"
import { esHashBcrypt } from "@/lib/pos/pin-cajero"

const E1 = 1
const E2 = 2

function req(pin: unknown, empresa: number | null = E1, user = 100) {
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (empresa) {
    headers["x-test-empresa"] = String(empresa)
    headers["x-test-user"] = String(user)
  }
  return new NextRequest("http://localhost/api/pos/auth/pin", {
    method: "POST",
    headers,
    body: JSON.stringify(pin === undefined ? {} : { pinCode: pin }),
  })
}

const cajero = (id: number, empresaId: number, pinCode: string | null) => ({
  id, nombre: `Cajero ${id}`, email: `c${id}@t`, rol: "cajero", empresaId, pinCode,
})

/** Simula que findMany filtra por empresa como lo haría la DB. */
function usuariosEnDb(rows: ReturnType<typeof cajero>[]) {
  mockPrismaClient.usuario.findMany.mockImplementation(async (args: any) =>
    rows.filter((r) => r.empresaId === args.where.empresaId && r.pinCode !== null),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockPrismaClient.logActividad.count.mockResolvedValue(0)
  mockPrismaClient.logActividad.create.mockResolvedValue({})
  mockPrismaClient.usuario.updateMany.mockResolvedValue({ count: 1 })
})

describe("esHashBcrypt", () => {
  it("detecta hashes por prefijo $2 y no confunde un PIN numérico", async () => {
    expect(esHashBcrypt(await bcrypt.hash("1234", 4))).toBe(true)
    expect(esHashBcrypt("1234")).toBe(false)
    expect(esHashBcrypt("$2abc")).toBe(false)
    expect(esHashBcrypt(null)).toBe(false)
  })
})

describe("POST /api/pos/auth/pin", () => {
  it("sin sesión → 401", async () => {
    const res = await POST(req("1234", null))
    expect(res.status).toBe(401)
  })

  it("sin PIN → 400", async () => {
    const res = await POST(req(undefined))
    expect(res.status).toBe(400)
  })

  it("login con PIN en texto plano: funciona y queda hasheado", async () => {
    usuariosEnDb([cajero(10, E1, "1234")])
    const res = await POST(req("1234"))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.token).toBe("tok.10.1")
    expect(json.usuario).toEqual({ id: 10, nombre: "Cajero 10", email: "c10@t", rol: "cajero", empresaId: E1 })

    expect(mockPrismaClient.usuario.updateMany).toHaveBeenCalledTimes(1)
    const upd = mockPrismaClient.usuario.updateMany.mock.calls[0][0]
    expect(upd.where).toMatchObject({ empresaId: E1, id: 10, pinCode: "1234" })
    expect(esHashBcrypt(upd.data.pinCode)).toBe(true)
    expect(await bcrypt.compare("1234", upd.data.pinCode)).toBe(true)
    expect(mockPrismaClient.logActividad.create).not.toHaveBeenCalled()
  })

  it("login con PIN hasheado: funciona y no re-escribe", async () => {
    usuariosEnDb([cajero(11, E1, await bcrypt.hash("4321", 4))])
    const res = await POST(req("4321"))
    expect(res.status).toBe(200)
    expect((await res.json()).usuario.id).toBe(11)
    expect(mockPrismaClient.usuario.updateMany).not.toHaveBeenCalled()
    const q = mockPrismaClient.usuario.findMany.mock.calls[0][0]
    expect(q.where).toMatchObject({ empresaId: E1, activo: true })
  })

  it("PIN incorrecto (contra texto plano y contra hash) → 401 y registra el fallo sin el PIN", async () => {
    usuariosEnDb([cajero(10, E1, "1234"), cajero(11, E1, await bcrypt.hash("4321", 4))])
    const res = await POST(req("9999"))
    expect(res.status).toBe(401)
    expect(mockPrismaClient.usuario.updateMany).not.toHaveBeenCalled()
    expect(mockPrismaClient.logActividad.create).toHaveBeenCalledTimes(1)
    const log = mockPrismaClient.logActividad.create.mock.calls[0][0].data
    expect(log).toMatchObject({ accion: "pos_pin_fallido", modulo: "pos", usuarioId: 100 })
    expect(JSON.stringify(log)).not.toContain("9999")
  })

  it("rate limit: tras 5 fallos en 15 min responde 429 aunque el PIN sea correcto", async () => {
    usuariosEnDb([cajero(10, E1, "1234")])
    mockPrismaClient.logActividad.count.mockResolvedValue(5)
    const res = await POST(req("1234"))
    expect(res.status).toBe(429)
    expect(res.headers.get("retry-after")).toBe("900")
    expect((await res.json()).codigo).toBe("PIN_BLOQUEADO")
    const c = mockPrismaClient.logActividad.count.mock.calls[0][0].where
    expect(c).toMatchObject({ modulo: "pos", accion: "pos_pin_fallido", usuarioId: 100 })
    expect(Date.now() - c.createdAt.gte.getTime()).toBeLessThanOrEqual(15 * 60 * 1000 + 1000)
    expect(mockPrismaClient.usuario.findMany).not.toHaveBeenCalled()
  })

  it("rate limit: con 4 fallos todavía valida (el 5º fallo devuelve 401 y se registra)", async () => {
    usuariosEnDb([cajero(10, E1, "1234")])
    mockPrismaClient.logActividad.count.mockResolvedValue(4)
    const res = await POST(req("0000"))
    expect(res.status).toBe(401)
    expect(mockPrismaClient.logActividad.create).toHaveBeenCalledTimes(1)
  })

  it("cross-tenant: el PIN de un usuario de otra empresa no sirve (401)", async () => {
    usuariosEnDb([cajero(20, E2, "5555"), cajero(21, E2, await bcrypt.hash("6666", 4))])
    expect((await POST(req("5555", E1))).status).toBe(401)
    expect((await POST(req("6666", E1))).status).toBe(401)
    // ...y en su propia empresa sí
    expect((await POST(req("5555", E2))).status).toBe(200)
  })

  it("la respuesta de éxito no expone el PIN ni el hash", async () => {
    const hash = await bcrypt.hash("4321", 4)
    usuariosEnDb([cajero(11, E1, hash)])
    const texto = await (await POST(req("4321"))).text()
    expect(texto).not.toContain(hash)
    expect(texto).not.toContain("$2")
    expect(texto).not.toContain("pinCode")
    expect(texto).not.toContain("4321")

    usuariosEnDb([cajero(10, E1, "1234")])
    const texto2 = await (await POST(req("1234"))).text()
    expect(texto2).not.toContain("$2")
    expect(texto2).not.toContain("pinCode")
  })
})
