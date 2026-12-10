import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest, NextResponse } from "next/server"

const { abrirPortal, empresaFindFirst } = vi.hoisted(() => ({
  abrirPortal: vi.fn(),
  empresaFindFirst: vi.fn(),
}))

vi.mock("@/lib/stripe/billing-portal", () => ({
  abrirPortalFacturacionEmpresa: abrirPortal,
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    empresa: { findFirst: empresaFindFirst },
  },
}))

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { POST } from "@/app/api/stripe/portal/route"

const mockAuth = getAuthContext as unknown as ReturnType<typeof vi.fn>

let autenticado = true
let rol = "dueno"

function postPortal(body?: Record<string, unknown>, headers?: Record<string, string>) {
  return POST(
    new NextRequest("http://localhost:3000/api/stripe/portal", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  autenticado = true
  rol = "dueno"
  process.env.STRIPE_SECRET_KEY = "sk_test_portal"
  process.env.NEXT_PUBLIC_APP_URL = "https://app.claver.test"
  empresaFindFirst.mockResolvedValue({
    id: 3,
    email: "dueno@fumi.test",
    nombre: "Fumi",
    razonSocial: "Fumigaciones SA",
  })
  abrirPortal.mockResolvedValue({ url: "https://billing.stripe.com/p/session/test_123" })
  mockAuth.mockImplementation(async () => {
    if (!autenticado) {
      return {
        ok: false,
        response: NextResponse.json({ error: "No autorizado" }, { status: 401 }),
      }
    }
    return {
      ok: true,
      auth: { userId: 9, email: "dueno@fumi.test", rol, empresaId: 3 },
    }
  })
})

describe("POST /api/stripe/portal", () => {
  it("sin token responde 401", async () => {
    autenticado = false
    const res = await postPortal()
    expect(res.status).toBe(401)
    expect(abrirPortal).not.toHaveBeenCalled()
  })

  it("rol cajero responde 403", async () => {
    rol = "cajero"
    const res = await postPortal()
    expect(res.status).toBe(403)
    expect(abrirPortal).not.toHaveBeenCalled()
  })

  it("propietario no abre el portal (canManageUsers no alcanza)", async () => {
    rol = "propietario"
    const res = await postPortal()
    expect(res.status).toBe(403)
    expect(abrirPortal).not.toHaveBeenCalled()
  })

  it("sin STRIPE_SECRET_KEY responde 503 también en development", async () => {
    process.env.NODE_ENV = "development"
    delete process.env.STRIPE_SECRET_KEY
    const res = await postPortal()
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: "Stripe no configurado" })
    expect(abrirPortal).not.toHaveBeenCalled()
    expect(res.status).not.toBe(200)
  })

  it("rol dueno con Stripe mockeado devuelve url", async () => {
    rol = "Dueno"
    const res = await postPortal()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ url: "https://billing.stripe.com/p/session/test_123" })
    expect(abrirPortal).toHaveBeenCalledWith({
      empresaId: 3,
      email: "dueno@fumi.test",
      nombre: "Fumigaciones SA",
      returnUrl: "https://app.claver.test/dashboard/mi-plan",
    })
  })

  it("rechaza una return_url externa", async () => {
    rol = "administrador"
    const res = await postPortal({ return_url: "https://evil.example/phish" })
    expect(res.status).toBe(400)
    expect(abrirPortal).not.toHaveBeenCalled()
  })
})
