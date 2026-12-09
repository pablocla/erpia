import { describe, it, expect, vi, beforeEach } from "vitest"
import { CLAVER_NAV } from "@/lib/marketing/brand-system"

const mockCreateMp = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    id: "sub_123",
    init_point: "https://mp.example/checkout",
    status: "pending",
    mock: false,
  }),
)

const mockTryCredit = vi.hoisted(() => vi.fn().mockResolvedValue({ paid: false }))

vi.mock("@/lib/billing/mercadopago-subscription", () => ({
  createMercadoPagoSubscription: mockCreateMp,
  activarSuscripcionPagada: vi.fn(),
}))

vi.mock("@/lib/partners/partner-wallet-service", () => ({
  tryPayWithPartnerCredit: mockTryCredit,
}))

vi.mock("@/lib/comercial/ofertas-comerciales", () => ({
  getOfertaEmpresa: vi.fn().mockResolvedValue({
    id: "core",
    nombre: "Claver Core",
    monetizar: ["core.claver"],
    precioPackArs: 39_900,
  }),
  resolvePrecioSku: vi.fn().mockReturnValue(39_900),
}))

// G-02: el gate de datos fiscales se testea en g02-factura-suscripcion.test.ts
vi.mock("@/lib/billing/datos-fiscales-suscriptor", () => ({
  asegurarDatosFiscalesParaCheckout: vi.fn().mockResolvedValue({
    cuit: "30-71234567-1",
    razonSocial: "Comercio Demo SRL",
    condicionIva: "RI",
  }),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    empresa: {
      findUnique: vi.fn().mockResolvedValue({ nombre: "Comercio Demo", email: "demo@claver.com.ar" }),
    },
  },
}))

import { createPlanSubscriptionCheckout } from "@/lib/billing/billing-checkout-service"

describe("Billing anual (-17% / 2 meses gratis) y navbar minimalista", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("cobra monthly * 10 en ciclo anual y envía billingCycle='annual' a Mercado Pago", async () => {
    const res = await createPlanSubscriptionCheckout({
      empresaId: 10,
      userId: 5,
      email: "owner@comercio.com.ar",
      billingCycle: "annual",
    })

    expect(res.billingCycle).toBe("annual")
    expect(res.monto).toBe(399_000)
    expect(mockCreateMp).toHaveBeenCalledWith(
      expect.objectContaining({
        priceArs: 399_000,
        billingCycle: "annual",
      }),
    )
  })

  it("cobra precio mensual normal cuando billingCycle es monthly o se omite", async () => {
    const res = await createPlanSubscriptionCheckout({
      empresaId: 10,
      userId: 5,
      email: "owner@comercio.com.ar",
    })

    expect(res.billingCycle).toBe("monthly")
    expect(res.monto).toBe(39_900)
    expect(mockCreateMp).toHaveBeenCalledWith(
      expect.objectContaining({
        priceArs: 39_900,
        billingCycle: "monthly",
      }),
    )
  })

  it("mantiene CLAVER_NAV en <= 5 items minimalistas", () => {
    expect(CLAVER_NAV.length).toBeLessThanOrEqual(5)
    expect(CLAVER_NAV.map((i) => i.href)).toContain("/claver/claverp/precios")
    expect(CLAVER_NAV.map((i) => i.href)).toContain("/claver/contacto")
  })
})
