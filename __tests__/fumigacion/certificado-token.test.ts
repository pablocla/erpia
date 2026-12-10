import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import {
  firmarCertificadoToken,
  verificarCertificadoToken,
} from "@/lib/fumigacion/certificado-token"
import { CERTIFICADO_PUBLICO_KEYS } from "@/lib/fumigacion/certificado-publico"

const { ordenFindFirst } = vi.hoisted(() => ({ ordenFindFirst: vi.fn() }))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    ordenServicio: { findFirst: ordenFindFirst },
  },
}))

import { GET } from "@/app/api/public/fumigacion/certificado/[token]/route"

const NOW = 1_700_000_000
const PROHIBIDO = /NOTA INTERNA|99999|Cliente Secreto|11-5555-5555|20-12345678-9|precioInterno|otrosClientes/i

beforeEach(() => {
  vi.clearAllMocks()
  process.env.CERT_TOKEN_SECRET = "cert-test-secret"
  delete process.env.JWT_SECRET
})

function tokenDe(empresaId: number, otId: number, exp = NOW + 3600) {
  return firmarCertificadoToken({ empresaId, otId, exp }, NOW)
}

/** La API pública compara `exp` contra el reloj real, no contra NOW. */
function tokenVigente(empresaId: number, otId: number) {
  return firmarCertificadoToken({
    empresaId,
    otId,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })
}

function getPublico(token: string) {
  return GET(new NextRequest("http://localhost/api/public/fumigacion/certificado/x"), {
    params: Promise.resolve({ token }),
  })
}

describe("certificado HMAC", () => {
  it("un token válido verifica el payload", () => {
    const token = tokenDe(4, 18, NOW + 120)
    expect(verificarCertificadoToken(token, NOW)).toEqual({
      ok: true,
      payload: { empresaId: 4, otId: 18, exp: NOW + 120 },
    })
  })

  it("un token alterado es inválido", () => {
    const token = tokenDe(4, 18)
    const [body, sig] = token.split(".")
    const flip = sig.endsWith("a") ? "b" : "a"
    const altered = `${body}.${sig.slice(0, -1)}${flip}`
    expect(verificarCertificadoToken(altered, NOW)).toEqual({ ok: false, reason: "invalido" })
  })

  it("un token expirado está vencido", () => {
    const token = tokenDe(4, 18, NOW - 10)
    expect(verificarCertificadoToken(token, NOW)).toEqual({ ok: false, reason: "vencido" })
  })

  it("firma con JWT_SECRET si no hay CERT_TOKEN_SECRET", () => {
    delete process.env.CERT_TOKEN_SECRET
    process.env.JWT_SECRET = "jwt-fallback-secret"
    const token = firmarCertificadoToken({ empresaId: 1, otId: 2, exp: NOW + 50 }, NOW)
    expect(verificarCertificadoToken(token, NOW).ok).toBe(true)
  })
})

describe("GET /api/public/fumigacion/certificado/[token]", () => {
  it("no devuelve campos prohibidos", async () => {
    const token = tokenVigente(7, 42)
    ordenFindFirst.mockResolvedValue({
      numero: "OT-00042",
      estado: "LISTO",
      fechaCreacion: new Date("2026-03-01T15:00:00.000Z"),
      metadata: {
        tipoServicio: "tratamiento",
        plaga: "cucarachas",
        sitio: "cocina",
        direccionSitio: "Av. Siempre Viva 123",
        fechaVencimientoCertificado: "2026-06-01",
        observacionesVisita: "NOTA INTERNA",
        montoCobrado: 99999,
        precioInterno: 99999,
      },
      empresa: {
        nombre: "Fumi",
        razonSocial: "Fumigaciones SA",
        cuit: "30-11111111-1",
        telefono: "11-5555-5555",
      },
      cliente: {
        nombre: "Cliente Secreto",
        telefono: "11-5555-5555",
        cuit: "20-12345678-9",
        direccion: "Otra dirección",
        email: "secreto@cliente.test",
      },
      otrosClientes: [{ nombre: "Cliente Secreto" }],
    })

    const res = await getPublico(token)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(Object.keys(json).sort()).toEqual([...CERTIFICADO_PUBLICO_KEYS].sort())
    expect(JSON.stringify(json)).not.toMatch(PROHIBIDO)
    expect(json).toMatchObject({
      numero: "OT-00042",
      fecha: "01/03/2026",
      tipoServicio: "Tratamiento",
      vigencia: "01/06/2026",
      estado: "Tratado",
      empresaNombre: "Fumigaciones SA",
      domicilioServicio: "Av. Siempre Viva 123",
    })
    expect(ordenFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 42, empresaId: 7 } }),
    )
  })

  it("OT de otra empresa (findFirst null) responde 404 aunque el token tenga otId", async () => {
    const token = tokenVigente(7, 99)
    ordenFindFirst.mockResolvedValue(null)

    const res = await getPublico(token)
    expect(res.status).toBe(404)
    expect(ordenFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 99, empresaId: 7 } }),
    )
  })

  it("token inválido responde 404 sin consultar la OT", async () => {
    const res = await getPublico("no-es-un-token")
    expect(res.status).toBe(404)
    expect(ordenFindFirst).not.toHaveBeenCalled()
  })

  it("token vencido responde 410 sin consultar la OT", async () => {
    const res = await getPublico(tokenDe(7, 42, NOW - 5))
    expect(res.status).toBe(410)
    expect(ordenFindFirst).not.toHaveBeenCalled()
  })
})
