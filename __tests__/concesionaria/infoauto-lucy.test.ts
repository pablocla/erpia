import { describe, it, expect } from "vitest"
import {
  buildLucyQuickReplyUrl,
  calcularLiquidacionConsignacion,
  calcularRankingVendedores,
  getInfoGridPorModelo,
} from "@/lib/concesionaria/infoauto-grid"

describe("InfoAuto InfoGrid + Lucy CRM / Liquidaciones", () => {
  it("getInfoGridPorModelo devuelve 10 años decrecientes con Toma < Salón", () => {
    const grid = getInfoGridPorModelo("Toyota", "Hilux", 2026)

    expect(grid).toHaveLength(10)
    expect(grid[0].anio).toBe(2026)
    expect(grid[9].anio).toBe(2017)
    expect(grid[0].valorReferencia).toBeGreaterThan(grid[5].valorReferencia)
    expect(grid[5].valorReferencia).toBeGreaterThan(grid[9].valorReferencia)
    for (const row of grid) {
      expect(row.valorTomaSugerido).toBeLessThan(row.valorSalonSugerido)
    }
  })

  it("buildLucyQuickReplyUrl arma links wa.me válidos para las 4 plantillas", () => {
    const plantillas = ["ficha", "permuta", "financiacion", "test_drive"] as const
    for (const plantilla of plantillas) {
      const url = buildLucyQuickReplyUrl({
        plantilla,
        telefono: "+54 9 11 5555-8899",
        clienteNombre: "Marcos",
        agenciaNombre: "Oroza Automotores",
        vehiculoLabel: "Toyota Hilux 2022",
        precioTexto: "USD 39.500",
        vitrinaUrl: "https://claver.com.ar/agencia/1",
      })
      expect(url.startsWith("https://wa.me/5491155558899?text=")).toBe(true)
      const decoded = decodeURIComponent(url.split("?text=")[1])
      expect(decoded).toContain("Marcos")
      expect(decoded).toContain("Oroza Automotores")
    }
  })

  it("calcularLiquidacionConsignacion descuenta comisión % y gastos correctamente", () => {
    const res = calcularLiquidacionConsignacion({
      precioVenta: 20_000_000,
      comisionPct: 5,
      comisionFija: 100_000,
      gastosUnidad: 350_000,
    })

    expect(res.comisionAgencia).toBe(1_100_000)
    expect(res.netoConsignante).toBe(18_550_000)
  })

  it("calcularRankingVendedores agrupa ventas por vendedor y ignora reservas", () => {
    const ranking = calcularRankingVendedores([
      { tipo: "venta", precioCierre: 20_000_000, vendedorNombre: "Nico", comisionVendedorMonto: 400_000 },
      { tipo: "venta", precioCierre: 30_000_000, vendedorNombre: "Nico", comisionVendedorMonto: 600_000 },
      { tipo: "venta", precioCierre: 18_000_000, vendedorNombre: "Sofía", comisionVendedorMonto: 360_000 },
      { tipo: "reserva", precioCierre: 25_000_000, vendedorNombre: "Sofía", comisionVendedorMonto: 0 },
    ])

    expect(ranking).toHaveLength(2)
    expect(ranking[0]).toEqual({
      vendedor: "Nico",
      ventas: 2,
      volumenTotal: 50_000_000,
      comisionesTotal: 1_000_000,
    })
    expect(ranking[1].vendedor).toBe("Sofía")
    expect(ranking[1].ventas).toBe(1)
  })
})
