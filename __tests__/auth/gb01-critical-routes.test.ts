/**
 * GB01 — 401 sin token y aislamiento de tenant en las 7 rutas críticas.
 * Prisma y AFIP quedan mockeados: no hay red ni DB.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
  whereEmpresa(empresaId: number, extra?: Record<string, unknown>) {
    return { ...(extra ?? {}), empresaId }
  },
}))

vi.mock("@/lib/auth/auth-service", () => ({
  AuthService: class {
    cambiarPassword() {
      return { success: true }
    }
  },
}))

vi.mock("@/lib/afip/factura-service", () => ({
  FacturaService: class {
    emitirFactura = vi.fn()
  },
}))

vi.mock("@/lib/afip/soap-client", () => ({
  AFIPSoapClient: class {
    authenticate = vi.fn()
  },
}))

vi.mock("@/lib/afip/padron-a5-client", () => ({
  PadronA5Client: class {
    getPersona = vi.fn()
  },
}))

vi.mock("@/lib/afip/wscdc-client", () => ({
  WSCDCClient: class {
    constatar = vi.fn()
  },
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { AuthService } from "@/lib/auth/auth-service"
import { POST as postEmitirFactura } from "@/app/api/afip/emitir-factura/route"
import { POST as padron } from "@/app/api/afip/padron/route"
import { POST as setupHomologacion } from "@/app/api/afip/setup-homologacion/route"
import { POST as wscdc } from "@/app/api/afip/wscdc/route"
import { GET as tiposComprobante } from "@/app/api/afip/tipos-comprobante/route"
import { GET as agendaGet, POST as agendaPost } from "@/app/api/agenda/route"
import { DELETE as borrarKey, POST as crearKey } from "@/app/api/agentes-keys/route"
import { POST as cambiarPasswordRoute } from "@/app/api/auth/cambiar-password/route"

const mockAuth = getAuthContext as unknown as ReturnType<typeof vi.fn>
const cambiarPassword = vi.spyOn(AuthService.prototype, "cambiarPassword")
const db = prisma as unknown as Record<string, Record<string, ReturnType<typeof vi.fn>>>

function req(url: string, body?: unknown, method = "POST") {
  return new NextRequest(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
}

function deny() {
  mockAuth.mockResolvedValue({
    ok: false,
    response: NextResponse.json({ error: "No autorizado" }, { status: 401 }),
  })
}

function allow(empresaId = 7, userId = 3) {
  mockAuth.mockResolvedValue({
    ok: true,
    auth: { userId, email: "admin@tenant.test", rol: "admin", empresaId },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.AFIP_ENTORNO
  if (!db.agentApiKey) {
    db.agentApiKey = {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    }
  }
})

describe("GB01 401 sin token", () => {
  it("emitir-factura", async () => {
    deny()
    const res = await postEmitirFactura(req("http://localhost/api/afip/emitir-factura", {}))
    expect(res.status).toBe(401)
  })

  it("padron", async () => {
    deny()
    const res = await padron(req("http://localhost/api/afip/padron", { cuit: "20111111112" }))
    expect(res.status).toBe(401)
  })

  it("setup-homologacion", async () => {
    deny()
    const res = await setupHomologacion(req("http://localhost/api/afip/setup-homologacion", {}))
    expect(res.status).toBe(401)
  })

  it("wscdc", async () => {
    deny()
    const res = await wscdc(req("http://localhost/api/afip/wscdc", {}))
    expect(res.status).toBe(401)
  })

  it("tipos-comprobante", async () => {
    deny()
    const res = await tiposComprobante(req("http://localhost/api/afip/tipos-comprobante", undefined, "GET"))
    expect(res.status).toBe(401)
  })

  it("agenda", async () => {
    deny()
    const res = await agendaGet(req("http://localhost/api/agenda", undefined, "GET"))
    expect(res.status).toBe(401)
  })

  it("agentes-keys", async () => {
    deny()
    const res = await borrarKey(req("http://localhost/api/agentes-keys?id=k-otra", undefined, "DELETE"))
    expect(res.status).toBe(401)
  })

  it("cambiar-password", async () => {
    deny()
    const res = await cambiarPasswordRoute(
      req("http://localhost/api/auth/cambiar-password", { passwordActual: "a", passwordNueva: "bbbbbb" }),
    )
    expect(res.status).toBe(401)
    expect(cambiarPassword).not.toHaveBeenCalled()
  })
})

describe("GB01 aislamiento de tenant", () => {
  it("emitir-factura: cliente de otra empresa → 404 y el where lleva el empresaId del token", async () => {
    allow(7)
    db.cliente.findFirst.mockResolvedValue(null)
    const res = await postEmitirFactura(
      req("http://localhost/api/afip/emitir-factura", {
        clienteId: 99,
        puntoVenta: 1,
        tipoCbte: 6,
        items: [{ descripcion: "Item", cantidad: 1, precioUnitario: 10, iva: 21 }],
        total: 12.1,
      }),
    )
    expect(res.status).toBe(404)
    expect(db.cliente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 99, empresaId: 7 } }),
    )
  })

  it("padron consulta la empresa del token, no otra", async () => {
    allow(7)
    db.empresa.findFirst.mockResolvedValue(null)
    const res = await padron(req("http://localhost/api/afip/padron", { cuit: "20111111112" }))
    expect(res.status).not.toBe(401)
    expect(db.empresa.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 7 } }),
    )
  })

  it("wscdc consulta la empresa del token, no otra", async () => {
    allow(7)
    db.empresa.findFirst.mockResolvedValue(null)
    const res = await wscdc(
      req("http://localhost/api/afip/wscdc", {
        cuitEmisor: "20111111112",
        tipoCbte: 1,
        puntoVenta: 1,
        numeroCbte: 10,
        fechaEmision: "20260101",
        importeTotal: 1210,
        codAutorizacion: "12345678901234",
        docTipoReceptor: 80,
        docNroReceptor: "20111111112",
      }),
    )
    expect(res.status).not.toBe(401)
    expect(db.empresa.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 7 } }),
    )
  })

  it("setup-homologacion no pisa el CUIT de otra empresa", async () => {
    allow(7)
    db.empresa.findFirst.mockResolvedValue({
      id: 7,
      cuit: "20111111111",
      razonSocial: "La mia",
      puntoVenta: 1,
    })
    const res = await setupHomologacion(
      req("http://localhost/api/afip/setup-homologacion", { cuit: "27999999999" }),
    )
    expect(res.status).toBe(404)
    expect(db.empresa.update).not.toHaveBeenCalled()
    expect(db.empresa.upsert).not.toHaveBeenCalled()
  })

  it("agenda: profesional de otra empresa → 404", async () => {
    allow(7)
    db.profesional.findFirst.mockResolvedValue(null)
    const res = await agendaGet(req("http://localhost/api/agenda?profesionalId=9", undefined, "GET"))
    expect(res.status).toBe(404)
    expect(db.profesional.findFirst).toHaveBeenCalledWith({
      where: { id: 9, empresaId: 7 },
      select: { id: true },
    })
  })

  it("agenda POST rechaza profesional ajeno", async () => {
    allow(7)
    db.profesional.findFirst.mockResolvedValue(null)
    const res = await agendaPost(
      req("http://localhost/api/agenda", {
        fecha: "2026-12-09",
        horaInicio: "10:00",
        horaFin: "10:30",
        profesionalId: 9,
      }),
    )
    expect(res.status).toBe(404)
    expect(db.turno.create).not.toHaveBeenCalled()
  })

  it("agentes-keys DELETE de otra empresa → 404 y el where usa el empresaId del token", async () => {
    allow(7)
    db.agentApiKey.findFirst.mockResolvedValue(null)
    const res = await borrarKey(req("http://localhost/api/agentes-keys?id=key-ajena", undefined, "DELETE"))
    expect(res.status).toBe(404)
    expect(db.agentApiKey.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "key-ajena", empresaId: 7 } }),
    )
  })

  it("agentes-keys crea la key en la empresa del token", async () => {
    allow(7)
    db.agentApiKey.create.mockResolvedValue({ id: "nueva", empresaId: 7 })
    const res = await crearKey(
      req("http://localhost/api/agentes-keys", { agentId: "cobranzas", floorId: "piso-1", permisos: ["caja.ver"] }),
    )
    expect(res.status).toBe(200)
    expect(db.agentApiKey.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ empresaId: 7, agentId: "cobranzas", floorId: "piso-1" }),
      }),
    )
  })

  it("cambiar-password usa el userId del token", async () => {
    allow(7, 3)
    cambiarPassword.mockResolvedValue({ success: true })
    const res = await cambiarPasswordRoute(
      req("http://localhost/api/auth/cambiar-password", {
        passwordActual: "actual1",
        passwordNueva: "nueva123",
      }),
    )
    expect(res.status).toBe(200)
    expect(cambiarPassword).toHaveBeenCalledWith(3, "actual1", "nueva123")
  })
})
