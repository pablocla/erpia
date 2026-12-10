import { describe, it, expect } from "vitest"
import {
  classifyTenantBilling,
  isAutoDemoTenant,
  sortBillingCategoryOrder,
} from "@/lib/ops/tenant-classification"

describe("tenant-classification (clientes reales vs demos y MP)", () => {
  it("detecta demos automáticas por origen, cuit, email o nombre", () => {
    expect(isAutoDemoTenant({ signupOrigen: "industry_demo", nombre: "Ferretería X" })).toBe(true)
    expect(isAutoDemoTenant({ demoIndustryId: "bar_restaurant", nombre: "Local" })).toBe(true)
    expect(isAutoDemoTenant({ cuit: "20-00000000-0", nombre: "Almacén Demo" })).toBe(true)
    expect(isAutoDemoTenant({ cuit: "DEMO-BAR-1", nombre: "Bar" })).toBe(true)
    expect(isAutoDemoTenant({ usuarioEmail: "demo-123@claver.com.ar", nombre: "X" })).toBe(true)
    expect(isAutoDemoTenant({ email: "testing@claver.com.ar", nombre: "Admin Testing" })).toBe(true)
    expect(isAutoDemoTenant({ nombre: "Bar Demo Centro" })).toBe(true)
    expect(isAutoDemoTenant({ nombre: "[DEMO FALLIDA] 174", email: "failed-demo-174@claver.com.ar", cuit: "20-6e2c1de9-0" })).toBe(true)
    expect(isAutoDemoTenant({ nombre: "[QA DEMO] Oficios & Obras 89654857", email: "qa-done-89654857@claver.com.ar", cuit: "20-89654857-0" })).toBe(true)
    expect(isAutoDemoTenant({ nombre: "Demo — Veterinaria" })).toBe(true)
  })

  it("no marca como demo un CUIT numérico real de 8 dígitos", () => {
    expect(
      isAutoDemoTenant({
        nombre: "Ferretería San Martín",
        cuit: "20-30123456-0",
        email: "contacto@ferreteria.com.ar",
      }),
    ).toBe(false)
  })

  it("nunca marca como demo a un cliente con suscripción MP autorizada o pago confirmado", () => {
    expect(
      isAutoDemoTenant({
        nombre: "Bar Demo VIP",
        signupOrigen: "industry_demo",
        mpSubscriptionStatus: "authorized",
      }),
    ).toBe(false)
    expect(
      isAutoDemoTenant({
        cuit: "20-00000000-0",
        pagosConfirmadosCount: 1,
      }),
    ).toBe(false)
  })

  it("clasifica correctamente pago_mp, pago_manual, mp_pendiente_o_fallido, trial_activo, sin_pago y demo_auto", () => {
    expect(
      classifyTenantBilling({
        nombre: "Distribuidora Norte",
        cuit: "30-71234567-8",
        mpSubscriptionStatus: "authorized",
        trialActivo: true,
      }),
    ).toEqual({
      esDemo: false,
      esReal: true,
      esPagoReal: true,
      categoria: "pago_mp",
      mpEstadoLabel: "Pagando por Mercado Pago",
    })

    expect(
      classifyTenantBilling({
        nombre: "Agencia Demo",
        cuit: "20-00000000-0",
        signupOrigen: "industry_demo",
        trialActivo: true,
      }),
    ).toEqual({
      esDemo: true,
      esReal: false,
      esPagoReal: false,
      categoria: "demo_auto",
      mpEstadoLabel: "Demo automática",
    })

    expect(
      classifyTenantBilling({
        nombre: "Taller Sur",
        cuit: "20-30111222-4",
        pagosConfirmadosCount: 2,
      }),
    ).toEqual({
      esDemo: false,
      esReal: true,
      esPagoReal: true,
      categoria: "pago_manual",
      mpEstadoLabel: "Pago registrado",
    })

    expect(
      classifyTenantBilling({
        nombre: "Kiosco Beta",
        cuit: "20-30111223-4",
        mpSubscriptionStatus: "paused",
      }),
    ).toEqual({
      esDemo: false,
      esReal: true,
      esPagoReal: false,
      categoria: "mp_pendiente_o_fallido",
      mpEstadoLabel: "MP pausado",
    })

    expect(
      classifyTenantBilling({
        nombre: "Vet Centro",
        cuit: "20-30111224-4",
        trialActivo: true,
      }),
    ).toEqual({
      esDemo: false,
      esReal: true,
      esPagoReal: false,
      categoria: "trial_activo",
      mpEstadoLabel: "En trial (sin MP)",
    })

    expect(
      classifyTenantBilling({
        nombre: "Empresa Antigua",
        cuit: "30-99888777-1",
      }),
    ).toEqual({
      esDemo: false,
      esReal: true,
      esPagoReal: false,
      categoria: "sin_pago",
      mpEstadoLabel: "Sin suscripción MP",
    })
  })

  it("ordena clientes pagos primero y demos al final", () => {
    const orden = [
      "demo_auto",
      "sin_pago",
      "pago_mp",
      "trial_activo",
      "pago_manual",
      "mp_pendiente_o_fallido",
    ] as const
    const sorted = [...orden].sort(
      (a, b) => sortBillingCategoryOrder(a) - sortBillingCategoryOrder(b),
    )
    expect(sorted).toEqual([
      "pago_mp",
      "pago_manual",
      "mp_pendiente_o_fallido",
      "trial_activo",
      "sin_pago",
      "demo_auto",
    ])
  })
})
