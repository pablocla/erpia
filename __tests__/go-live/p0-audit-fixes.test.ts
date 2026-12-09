import { beforeEach, describe, expect, it, vi } from "vitest"

const mockPrisma = vi.hoisted(() => ({
  ordenServicio: {
    updateMany: vi.fn(),
    findFirst: vi.fn(),
  },
  paciente: {
    findFirst: vi.fn(),
  },
  empresa: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  parametroFiscal: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
  suscripcionModulo: {
    upsert: vi.fn(),
    updateMany: vi.fn(),
  },
  productoComercial: {
    findUnique: vi.fn().mockResolvedValue(null),
  },
}))

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}))

vi.mock("@/lib/partners/affiliate-service", () => ({
  registrarComisionesPorPago: vi.fn().mockResolvedValue({ creadas: 0 }),
}))

vi.mock("@/lib/email/email-service", () => ({
  emailService: {
    isConfigured: vi.fn().mockReturnValue(false),
    enviar: vi.fn().mockResolvedValue({ ok: true }),
  },
}))

import { OTService } from "@/lib/ot/ot-service"
import { historiaClinicaService } from "@/lib/historia-clinica/historia-clinica-service"
import {
  CLAVER_PRECIOS_ANUAL_ARS,
  CLAVER_PRECIOS_MENSUAL_ARS,
  CLAVER_PRICING_TABLE,
  PRECIO_MINIMO_SUSCRIPCION_ARS,
  calcularAnualNeto,
  calcularMontoConIva,
} from "@/lib/comercial/precios"
import { CLAVER_BUNDLES, CLAVER_CORE } from "@/lib/marketing/pricing-catalog"
import {
  createMercadoPagoSubscription,
  empresaIdDesdeExternalRef,
  handleMercadoPagoWebhook,
} from "@/lib/billing/mercadopago-subscription"
import { normalizeWhatsappAr, sanitizeUtmPayload } from "@/lib/auth/whatsapp-normalize"
import { normalizarRolSistema, requirePermiso } from "@/lib/auth/permisos-guard"

describe("Auditoria P0 CLV-00..CLV-06", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.MP_ACCESS_TOKEN
    delete process.env.MP_MOCK
  })

  describe("CLV-00: Cierre multi-tenant OT y Historia Clinica", () => {
    it("OTService.cambiarEstado valida estados permitidos y usa empresaId en updateMany", async () => {
      const ot = new OTService()
      await expect(ot.cambiarEstado(10, 5, "ESTADO_FALSO")).rejects.toThrow("Estado de OT inválido")

      mockPrisma.ordenServicio.updateMany.mockResolvedValueOnce({ count: 1 })
      mockPrisma.ordenServicio.findFirst.mockResolvedValueOnce({ id: 5, empresaId: 10, estado: "LISTO" })

      const res = await ot.cambiarEstado(10, 5, "listo")
      expect(res?.estado).toBe("LISTO")
      expect(mockPrisma.ordenServicio.updateMany).toHaveBeenCalledWith({
        where: { id: 5, empresaId: 10, activo: true },
        data: { estado: "LISTO" },
      })
    })

    it("historiaClinicaService.obtenerPaciente filtra por cliente.empresaId", async () => {
      mockPrisma.paciente.findFirst.mockResolvedValueOnce({ id: 9, nombre: "Bobby" })
      const p = await historiaClinicaService.obtenerPaciente(9, 42)
      expect(p?.nombre).toBe("Bobby")
      expect(mockPrisma.paciente.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 9, cliente: { empresaId: 42 } },
        }),
      )
    })
  })

  describe("CLV-01: Fuente unica de precios tabla 3 de diciembre", () => {
    it("alinea piso, Starter, Pack Bar, Pro, Omnicanal y Setup", () => {
      expect(PRECIO_MINIMO_SUSCRIPCION_ARS).toBe(20_000)
      expect(CLAVER_PRICING_TABLE.starterMensualNeto).toBe(29_900)
      expect(CLAVER_PRICING_TABLE.packBarMensualNeto).toBe(34_900)
      expect(CLAVER_PRICING_TABLE.proMensualNeto).toBe(49_900)
      expect(CLAVER_PRICING_TABLE.omnicanalTotalMensualNeto).toBe(84_800)
      expect(CLAVER_PRICING_TABLE.setupUnicoNeto).toBe(50_000)

      expect(CLAVER_CORE.priceMonthly).toBe(49_900)
      const omni = CLAVER_BUNDLES.find((b) => b.id === "omnicanal")
      expect(omni?.priceMonthly).toBe(34_900)
      expect(omni?.totalMonthly).toBe(84_800)

      expect(calcularAnualNeto(CLAVER_PRECIOS_MENSUAL_ARS.starter)).toBe(299_000)
      expect(CLAVER_PRECIOS_ANUAL_ARS.pro).toBe(499_000)
      expect(CLAVER_PRECIOS_ANUAL_ARS.omnicanalTotal).toBe(848_000)
      expect(calcularMontoConIva(29_900)).toBe(36_179)
    })
  })

  describe("CLV-02: Mercado Pago IVA 21%, webhook resiliente, idempotencia y dunning", () => {
    it("cobra neto * 1.21 en MP preapproval", async () => {
      process.env.MP_ACCESS_TOKEN = "TEST-MP-TOKEN-NO-MOCK"
      process.env.MP_MOCK = "0"
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: "sub_real_1",
          init_point: "https://mp.example/checkout",
          status: "pending",
        }),
      })
      vi.stubGlobal("fetch", fetchMock)

      mockPrisma.empresa.update.mockResolvedValueOnce({ id: 7 })

      const res = await createMercadoPagoSubscription({
        empresaId: 7,
        planName: "Starter",
        priceArs: 29_900,
        payerEmail: "owner@negocio.com.ar",
        sku: "core.claver",
      })

      expect(res.mock).toBe(false)
      const [, init] = fetchMock.mock.calls[0]
      const body = JSON.parse(String(init.body))
      expect(body.auto_recurring.transaction_amount).toBe(36_179)
      vi.unstubAllGlobals()
    })

    it("resuelve external_reference, deduplica webhook repetido y aplica gracia 5 dias en paused", async () => {
      expect(empresaIdDesdeExternalRef("claver-empresa-77-sku-core.claver-annual")).toBe(77)

      process.env.MP_ACCESS_TOKEN = "TEST-MP-TOKEN-NO-MOCK"
      process.env.MP_MOCK = "0"

      const fetchPaused = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: "paused",
          external_reference: "claver-empresa-77-sku-core.claver",
        }),
      })
      vi.stubGlobal("fetch", fetchPaused)

      mockPrisma.empresa.findFirst.mockResolvedValueOnce(null)
      mockPrisma.empresa.findUnique.mockResolvedValueOnce({
        id: 77,
        email: "owner@negocio.com.ar",
        mpSubscriptionStatus: "authorized",
      })
      mockPrisma.parametroFiscal.findUnique.mockResolvedValueOnce(null) // idempotencia no previa
      mockPrisma.parametroFiscal.findUnique.mockResolvedValueOnce(null) // grace no previa
      mockPrisma.parametroFiscal.upsert.mockResolvedValue({})
      mockPrisma.empresa.update.mockResolvedValue({ id: 77 })
      mockPrisma.suscripcionModulo.updateMany.mockResolvedValue({ count: 1 })

      await handleMercadoPagoWebhook({
        id: "evt_pause_1",
        type: "subscription_preapproval",
        data: { id: "sub_77" },
      })

      // Persistió billing_grace_until (~5 días en el futuro), sin desactivar hoy
      expect(mockPrisma.parametroFiscal.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            empresaId: 77,
            clave: "billing_grace_until",
          }),
        }),
      )
      const graciaCall = mockPrisma.suscripcionModulo.updateMany.mock.calls[0][0]
      expect(graciaCall.data.vigenciaHasta.getTime()).toBeGreaterThan(Date.now() + 4 * 86_400_000)

      // Segundo webhook idéntico -> deduplicado
      mockPrisma.empresa.findFirst.mockResolvedValueOnce({
        id: 77,
        email: "owner@negocio.com.ar",
        mpSubscriptionStatus: "paused",
      })
      mockPrisma.parametroFiscal.findUnique.mockResolvedValueOnce({
        descripcion: "evt_pause_1",
      })
      const dup = await handleMercadoPagoWebhook({
        id: "evt_pause_1",
        type: "subscription_preapproval",
        data: { id: "sub_77" },
      })
      expect(dup).toEqual({ received: true, deduplicated: true })

      vi.unstubAllGlobals()
    })
  })

  describe("CLV-03: WhatsApp +54 9 y UTM sanitizados", () => {
    it("normaliza numeros argentinos locales a +54 9 y rechaza cortos", () => {
      expect(normalizeWhatsappAr("11 5555-1234")).toBe("+54 9 1155551234")
      expect(normalizeWhatsappAr("011 15-5555-1234")).toBe("+54 9 1155551234")
      expect(normalizeWhatsappAr("54 9 341 512 3456")).toBe("+54 9 3415123456")
      expect(normalizeWhatsappAr("12345")).toBeNull()
    })

    it("sanitiza UTMs y fbclid", () => {
      expect(sanitizeUtmPayload({ utm_source: " tiktok ", fbclid: "" })).toEqual({
        utm_source: "tiktok",
      })
      expect(sanitizeUtmPayload({})).toBeNull()
    })
  })

  describe("CLV-06: Guard de permisos por rol en servidor", () => {
    it("normaliza admin legacy a dueno", () => {
      expect(normalizarRolSistema("administrador")).toBe("dueno")
      expect(normalizarRolSistema("cajero")).toBe("cajero")
    })

    it("deniega al cajero anular ventas (403) y permite al dueno/gerente", () => {
      const deniedCajero = requirePermiso({ rol: "cajero" }, "ventas", "anular")
      expect(deniedCajero?.status).toBe(403)

      expect(requirePermiso({ rol: "gerente" }, "ventas", "anular")).toBeNull()
      expect(requirePermiso({ rol: "administrador" }, "ventas", "anular")).toBeNull()
      expect(requirePermiso({ rol: "mozo" }, "caja", "cerrar_caja")?.status).toBe(403)
    })
  })
})
