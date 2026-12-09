import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mockPrisma = vi.hoisted(() => ({
  logActividad: {
    count: vi.fn(),
    create: vi.fn(),
  },
  empresa: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  producto: {
    count: vi.fn(),
  },
  vehiculoConcesionaria: {
    count: vi.fn(),
    findMany: vi.fn(),
  },
  nicheMovimiento: {
    findMany: vi.fn(),
  },
  oficioTrabajo: {
    findFirst: vi.fn(),
    updateMany: vi.fn(),
  },
  $transaction: vi.fn(),
  cuentaCobrar: { findFirst: vi.fn(), updateMany: vi.fn() },
}))

const mockSeedBarDemo = vi.hoisted(() => vi.fn())
const mockProvisionIndustryDemo = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}))

vi.mock("@/lib/provisioning/seed-bar-demo", () => ({
  seedBarDemo: mockSeedBarDemo,
}))

vi.mock("@/lib/comercial/industry-demo-service", () => ({
  provisionIndustryDemo: mockProvisionIndustryDemo,
}))

import { checkRateLimitDb } from "@/lib/auth/rate-limiter-db"
import { resolverEmpresaPublica } from "@/lib/hospitalidad/comanda-mesa-service"
import { GET as getAgencia } from "@/app/api/public/agencia/[empresaId]/route"
import { POST as postTasar } from "@/app/api/public/tasar/route"
import { registrarCobroSaldoTrabajo } from "@/lib/oficios/oficios-service"
import sitemap from "@/app/sitemap"

describe("Batch 2: CLV-04, CLV-05, CLV-07 y CLV-09", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe("CLV-04: Rate limiter Postgres + self-healing demos", () => {
    it("checkRateLimitDb permite hasta el límite y devuelve 429 en el intento 16 entre instancias", async () => {
      const req = new NextRequest("https://claver.com.ar/api/onboarding/industry-demo", {
        method: "POST",
        headers: { "x-forwarded-for": "181.20.30.40" },
      })

      mockPrisma.logActividad.count.mockResolvedValueOnce(14)
      mockPrisma.logActividad.create.mockResolvedValueOnce({ id: 1 })
      const ok = await checkRateLimitDb(req, "industry-demo", 15, 15 * 60 * 1000)
      expect(ok).toBeNull()
      expect(mockPrisma.logActividad.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            modulo: "rate_limit",
            accion: "rate_limit:industry-demo",
            ip: "181.20.30.40",
          }),
        }),
      )

      mockPrisma.logActividad.count.mockResolvedValueOnce(15)
      const blocked = await checkRateLimitDb(req, "industry-demo", 15, 15 * 60 * 1000)
      expect(blocked?.status).toBe(429)
      expect(blocked?.headers.get("Retry-After")).toBe("900")
    })

    it("resolverEmpresaPublica('bar-demo') auto-siembra cuando falta la empresa demo", async () => {
      mockPrisma.empresa.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 77, nombre: "Cervecería Claver Demo" })
      mockPrisma.producto.count.mockResolvedValueOnce(18)
      mockSeedBarDemo.mockResolvedValueOnce({ empresaId: 77 })

      const emp = await resolverEmpresaPublica("bar-demo")
      expect(mockSeedBarDemo).toHaveBeenCalledTimes(1)
      expect(emp).toEqual({ id: 77, nombre: "Cervecería Claver Demo" })
    })

    it("GET /api/public/agencia/demo auto-provisiona cuando aún no hay vehículos", async () => {
      mockPrisma.empresa.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 88,
          nombre: "Claver Motors Demo",
          telefono: "+54 9 341 555-0100",
          direccion: "Av. Pellegrini 1420, Rosario",
        })
      mockPrisma.empresa.create.mockResolvedValueOnce({
        id: 88,
        nombre: "Claver Motors Demo",
        telefono: "+54 9 341 555-0100",
        direccion: "Av. Pellegrini 1420, Rosario",
      })
      mockPrisma.vehiculoConcesionaria.count.mockResolvedValueOnce(0)
      mockProvisionIndustryDemo.mockResolvedValueOnce({})
      mockPrisma.vehiculoConcesionaria.findMany.mockResolvedValueOnce([
        {
          id: 1,
          marca: "Volkswagen",
          modelo: "Gol Trend",
          anio: 2018,
          kilometros: 74000,
          precioVenta: 12400000,
          consignacion: false,
          observaciones: "Listo",
        },
      ])
      mockPrisma.nicheMovimiento.findMany.mockResolvedValueOnce([])

      const res = await getAgencia(new NextRequest("https://claver.com.ar/api/public/agencia/demo"), {
        params: Promise.resolve({ empresaId: "demo" }),
      })
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(mockProvisionIndustryDemo).toHaveBeenCalledWith(88, "concesionaria")
      expect(json.vehiculos).toHaveLength(1)
      expect(json.vehiculos[0].modelo).toBe("Gol Trend")
    })
  })

  describe("CLV-05: Sitemap comercial limpio", () => {
    it("excluye /claver/agent-city y /claver/protheus e incluye /tasar", () => {
      const entries = sitemap()
      const urls = entries.map((e) => e.url)
      expect(urls.some((u) => u.endsWith("/tasar"))).toBe(true)
      expect(urls.some((u) => u.includes("/claver/agent-city"))).toBe(false)
      expect(urls.some((u) => u.includes("/claver/protheus"))).toBe(false)
    })
  })

  describe("CLV-07: Endpoint público /api/public/tasar", () => {
    it("valida entrada y calcula toma/salón con comparables reales de Mercado Libre", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            results: [
              { id: "MLA1", title: "Gol Trend 2018", price: 11_800_000, currency_id: "ARS", permalink: "https://auto.mercadolibre.com.ar/1" },
              { id: "MLA2", title: "Gol Trend 2018", price: 12_200_000, currency_id: "ARS", permalink: "https://auto.mercadolibre.com.ar/2" },
              { id: "MLA3", title: "Gol Trend 2018", price: 12_500_000, currency_id: "ARS", permalink: "https://auto.mercadolibre.com.ar/3" },
            ],
          }),
        }),
      )

      const req = new NextRequest("https://claver.com.ar/api/public/tasar", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "181.20.30.99" },
        body: JSON.stringify({
          marca: "Volkswagen",
          modelo: "Gol Trend",
          anio: 2018,
          kilometros: 80000,
          estadoEstetico: "bueno",
        }),
      })

      const res = await postTasar(req)
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.ok).toBe(true)
      expect(json.tasacion.cantidadComparables).toBe(3)
      expect(json.tasacion.precioVentaSugerido).toBe(12_200_000)
      expect(json.tasacion.precioTomaSugerido).toBe(Math.round(12_200_000 * 0.83))
    })

    it("rechaza payload inválido con 400", async () => {
      const req = new NextRequest("https://claver.com.ar/api/public/tasar", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "181.20.30.99" },
        body: JSON.stringify({ marca: "A", modelo: "", anio: 1900 }),
      })
      const res = await postTasar(req)
      expect(res.status).toBe(400)
    })
  })

  describe("CLV-09: Cobro de saldo en Oficios", () => {
    it("marca saldoPagado y pasa EN_CURSO a FINALIZADO scoped por empresaId", async () => {
      mockPrisma.oficioTrabajo.findFirst
        .mockResolvedValueOnce({ id: "tr-1", empresaId: 12, estado: "EN_CURSO" })
        .mockResolvedValueOnce({
          id: "tr-1",
          empresaId: 12,
          estado: "FINALIZADO",
          saldoPagado: true,
          medioPagoFinal: "transferencia",
        })
      mockPrisma.oficioTrabajo.updateMany.mockResolvedValueOnce({ count: 1 })
      mockPrisma.$transaction.mockImplementationOnce(async (fn: (t: unknown) => unknown) => fn(mockPrisma))

      const res = await registrarCobroSaldoTrabajo(12, "tr-1", {
        medioPagoFinal: "transferencia",
      })
      expect(mockPrisma.oficioTrabajo.updateMany).toHaveBeenCalledWith({
        where: { id: "tr-1", empresaId: 12, saldoPagado: false },
        data: {
          saldoPagado: true,
          medioPagoFinal: "transferencia",
          estado: "FINALIZADO",
        },
      })
      expect(res?.saldoPagado).toBe(true)
      expect(res?.estado).toBe("FINALIZADO")
    })
  })
})
