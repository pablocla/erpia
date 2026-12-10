import { describe, expect, it } from "vitest"
import { calcularVpdKpa, evaluarAmbienteSala } from "@/lib/iot/vpd-cannabis"

describe("calcularVpdKpa", () => {
  it("25 °C y 60% HR da 0,909 kPa con offset de hoja -2", () => {
    const vpd = calcularVpdKpa(25, 60)
    expect(vpd).toBe(calcularVpdKpa(25, 60, -2))
    expect(Math.abs(vpd - 0.909)).toBeLessThanOrEqual(0.01)
    expect(vpd).toBe(0.909)
  })

  it("no devuelve VPD negativo", () => {
    expect(calcularVpdKpa(25, 100)).toBe(0)
  })
})

describe("evaluarAmbienteSala", () => {
  it("floración en rango es óptimo", () => {
    const r = evaluarAmbienteSala("floracion", {
      tempC: 25,
      humedadPct: 48,
      co2Ppm: 1100,
      ph: 6.1,
      ec: 1.8,
    })
    expect(r.semaforo).toBe("optimo")
    expect(r.vpdKpa).toBeGreaterThanOrEqual(1.2)
    expect(r.vpdKpa).toBeLessThanOrEqual(1.6)
  })

  it("un grado de más en floración es alerta", () => {
    const r = evaluarAmbienteSala("floracion", { tempC: 27, humedadPct: 50 })
    expect(r.semaforo).toBe("alerta")
  })

  it("secado con HR 70 es crítico por botrytis", () => {
    const r = evaluarAmbienteSala("secado", { tempC: 19, humedadPct: 70 })
    expect(r.semaforo).toBe("critico")
    expect(r.recomendaciones.some((texto) => texto.includes("bajar humedad bajo 65% para evitar botrytis"))).toBe(true)
  })

  it("en secado no evalúa pH, EC ni CO2", () => {
    const r = evaluarAmbienteSala("secado", {
      tempC: 20,
      humedadPct: 55,
      ph: 1,
      ec: 9,
      co2Ppm: 50,
    })
    expect(r.semaforo).toBe("alerta")
    const texto = r.recomendaciones.join(" ")
    expect(texto).not.toContain("pH")
    expect(texto).not.toContain("EC")
    expect(texto).not.toContain("CO₂")
  })
})
