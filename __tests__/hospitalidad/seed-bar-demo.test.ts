/**
 * Seed demo bar: idempotente, sin AFIP, sin usuarios, carta creíble, nav oculta solo para el tenant.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/fiscal/emission-config", () => ({ saveFiscalEmissionConfig: vi.fn(async () => undefined) }))
vi.mock("@/lib/config/rubro-config-service", () => ({ setFeature: vi.fn(async () => undefined) }))
vi.mock("@/lib/ops/tenant-plan-service", () => ({ setTenantPlan: vi.fn(async () => ({ id: "Pro" })) }))

import { saveFiscalEmissionConfig } from "@/lib/fiscal/emission-config"
import { setFeature } from "@/lib/config/rubro-config-service"
import { setTenantPlan } from "@/lib/ops/tenant-plan-service"
import {
  BAR_DEMO_CARTA,
  BAR_DEMO_NAV_OCULTA,
  resetBarDemo,
  seedBarDemo,
} from "@/lib/provisioning/seed-bar-demo"
import { isHrefOcultoPorTenant, parsearPathsOcultos } from "@/lib/comercial/nav-tenant-hide"
import { estacionDeCategoria } from "@/lib/hospitalidad/estaciones"

let seq = 0
beforeEach(() => {
  vi.clearAllMocks()
  seq = 0
  const idRow = async () => ({ id: ++seq })
  mockPrismaClient.empresa.findUnique.mockResolvedValue(null)
  mockPrismaClient.empresa.create.mockResolvedValue({ id: 50 })
  mockPrismaClient.productoComercial.upsert.mockResolvedValue({})
  mockPrismaClient.suscripcionModulo.upsert.mockResolvedValue({})
  mockPrismaClient.cliente.findFirst.mockResolvedValue(null)
  mockPrismaClient.cliente.create.mockResolvedValue({ id: 1 })
  mockPrismaClient.categoria.findFirst.mockResolvedValue(null)
  mockPrismaClient.categoria.create.mockImplementation(idRow)
  mockPrismaClient.producto.upsert.mockImplementation(idRow)
  mockPrismaClient.listaMateriales.upsert.mockImplementation(idRow)
  mockPrismaClient.componenteBOM.deleteMany.mockResolvedValue({ count: 0 })
  mockPrismaClient.componenteBOM.createMany.mockResolvedValue({ count: 1 })
  mockPrismaClient.salon.findFirst.mockResolvedValue(null)
  mockPrismaClient.salon.create.mockImplementation(idRow)
  mockPrismaClient.mesa.upsert.mockResolvedValue({})
})

describe("seedBarDemo", () => {
  it("crea tenant DEMO sin AFIP, sin usuarios, con carta, mesas, recetas y nav oculta", async () => {
    const r = await seedBarDemo()
    expect(r.empresaCreada).toBe(true)
    expect(mockPrismaClient.empresa.create.mock.calls[0][0].data).toMatchObject({
      cuit: "DEMO-BAR-0001",
      rubro: "bar_restaurant",
      modoLite: "completo",
    })
    expect(saveFiscalEmissionConfig).toHaveBeenCalledWith(50, { modoComprobante: "ticket_solo", permitirTicketSinAfip: true })
    expect(setFeature).toHaveBeenCalledWith(50, "facturacion_afip", { activado: false })
    expect(setFeature).toHaveBeenCalledWith(50, "menu_qr_pedidos", { activado: true })
    expect(setFeature).toHaveBeenCalledWith(50, "nav_ocultar_paths", { activado: true, parametros: { paths: [...BAR_DEMO_NAV_OCULTA] } })
    expect(setTenantPlan).toHaveBeenCalledWith(50, "Pro")
    expect(mockPrismaClient.usuario.create).not.toHaveBeenCalled()

    expect(r.platos).toBeGreaterThanOrEqual(25)
    expect(mockPrismaClient.mesa.upsert).toHaveBeenCalledTimes(12)
    expect(r.salones).toHaveLength(2)
    expect(mockPrismaClient.listaMateriales.upsert).toHaveBeenCalledTimes(r.recetas)
    // productos siempre con el empresaId del tenant
    for (const call of mockPrismaClient.producto.upsert.mock.calls) {
      expect(call[0].where.empresaId_codigo.empresaId).toBe(50)
    }
  })

  it("idempotente: si la empresa existe no la recrea", async () => {
    mockPrismaClient.empresa.findUnique.mockResolvedValue({ id: 50 })
    mockPrismaClient.cliente.findFirst.mockResolvedValue({ id: 1 })
    const r = await seedBarDemo()
    expect(r.empresaCreada).toBe(false)
    expect(mockPrismaClient.empresa.create).not.toHaveBeenCalled()
    expect(mockPrismaClient.cliente.create).not.toHaveBeenCalled()
  })

  it("carta creíble: precios ARS ≥ $3.000, códigos únicos, barra y cocina representadas", () => {
    expect(BAR_DEMO_CARTA.every((p) => p.precio >= 3000)).toBe(true)
    expect(new Set(BAR_DEMO_CARTA.map((p) => p.codigo)).size).toBe(BAR_DEMO_CARTA.length)
    const est = new Set(BAR_DEMO_CARTA.map((p) => estacionDeCategoria({ nombre: p.categoria })))
    expect(est.has("barra")).toBe(true)
    expect(est.has("cocina")).toBe(true)
    expect(BAR_DEMO_CARTA.some((p) => /claver/i.test(p.nombre))).toBe(false)
  })

  it("reset falla si no existe el tenant", async () => {
    await expect(resetBarDemo()).rejects.toThrow(/no existe/)
  })
})

describe("nav oculta por tenant", () => {
  it("solo con override activo y paths válidos", () => {
    expect(parsearPathsOcultos(null)).toEqual([])
    expect(parsearPathsOcultos({ activado: false, parametros: { paths: ["/dashboard/x"] } })).toEqual([])
    expect(parsearPathsOcultos({ activado: true, parametros: { paths: ["/dashboard/hospitalidad/delivery", "/", 3] } })).toEqual([
      "/dashboard/hospitalidad/delivery",
    ])
  })
  it("matchea exacto o subruta, no prefijos parciales", () => {
    const o = ["/dashboard/hospitalidad/delivery", "/dashboard/clientes/retencion"]
    expect(isHrefOcultoPorTenant("/dashboard/hospitalidad/delivery", o)).toBe(true)
    expect(isHrefOcultoPorTenant("/dashboard/clientes/retencion?x=1", o)).toBe(true)
    expect(isHrefOcultoPorTenant("/dashboard/hospitalidad", o)).toBe(false)
    expect(isHrefOcultoPorTenant("/dashboard/clientes", o)).toBe(false)
    expect(isHrefOcultoPorTenant("/dashboard/hospitalidad/delivery-x", o)).toBe(false)
    expect(isHrefOcultoPorTenant("/dashboard/hospitalidad/delivery", [])).toBe(false)
  })
})
