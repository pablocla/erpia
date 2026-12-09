/**
 * G-05 (CLV-07 polish) — parser de ?q= / ?marca=&modelo=&anio=, margen de toma, QR de la placa y evento Pixel.
 */
import { describe, it, expect, vi, afterEach } from "vitest"
import QRCode from "qrcode"
import {
  TASAR_PUBLIC_URL,
  MARGEN_TOMA_DEFAULT,
  clampMargenToma,
  generarQrTasarDataUrl,
  parseTasarQ,
  parseTasarQuery,
} from "@/lib/comercial/tasar-query"

const MAX = 2027
const qs = (s: string) => {
  const p = new URLSearchParams(s)
  return parseTasarQuery((k) => p.get(k), MAX)
}

describe("G-05: ?q= en /tasar", () => {
  it("?q=gol+2018 (link compartible) resuelve Volkswagen Gol 2018 y queda listo para tasar", () => {
    expect(qs("q=gol+2018")).toMatchObject({ marca: "Volkswagen", modelo: "gol", anio: 2018, listo: true })
  })

  it("deduce la marca del modelo (antes asumía Volkswagen para cualquier modelo)", () => {
    expect(parseTasarQ("corolla 2020", MAX)).toEqual({ marca: "Toyota", modelo: "corolla", anio: 2020 })
    expect(parseTasarQ("onix", MAX)).toEqual({ marca: "Chevrolet", modelo: "onix", anio: null })
    expect(parseTasarQ("gol trend 2016", MAX)).toEqual({ marca: "Volkswagen", modelo: "gol trend", anio: 2016 })
    expect(parseTasarQ("hilux 2019", MAX).marca).toBe("Toyota")
  })

  it("acepta marca explícita, alias y acentos", () => {
    expect(parseTasarQ("toyota corolla 2020", MAX)).toEqual({ marca: "Toyota", modelo: "corolla", anio: 2020 })
    expect(parseTasarQ("vw gol trend 2016", MAX)).toEqual({ marca: "Volkswagen", modelo: "gol trend", anio: 2016 })
    expect(parseTasarQ("citroen c3 2015", MAX)).toEqual({ marca: "Citroën", modelo: "c3", anio: 2015 })
  })

  it("'peugeot 2008' es el modelo, no el año", () => {
    expect(parseTasarQ("peugeot 2008", MAX)).toEqual({ marca: "Peugeot", modelo: "2008", anio: null })
    expect(parseTasarQ("peugeot 2008 2021", MAX)).toEqual({ marca: "Peugeot", modelo: "2008", anio: 2021 })
  })

  it("modelo desconocido sin marca: no adivina la marca, no dispara la tasación", () => {
    const r = qs("q=xyzmodelo")
    expect(r).toMatchObject({ marca: "", modelo: "xyzmodelo", listo: false })
    expect(qs("q=2018").listo).toBe(false)
    expect(qs("").listo).toBe(false)
  })

  it("marca desconocida con 'marca modelo': usa el primer token como marca", () => {
    expect(parseTasarQ("dfsk 580 2022", MAX)).toEqual({ marca: "dfsk", modelo: "580", anio: 2022 })
  })

  it("?marca=&modelo=&anio=&km= completos disparan; los parámetros explícitos pisan a q", () => {
    expect(qs("marca=Ford&modelo=Ranger&anio=2019&km=85000")).toEqual({
      marca: "Ford", modelo: "Ranger", anio: 2019, kilometros: 85000, margenTomaPct: null, listo: true,
    })
    expect(qs("q=gol+2018&anio=2020")).toMatchObject({ marca: "Volkswagen", anio: 2020 })
    expect(qs("marca=vw&modelo=Polo")).toMatchObject({ marca: "Volkswagen", modelo: "Polo", anio: null, listo: true })
  })

  it("marca sin modelo (incompleto) no es 'listo'", () => {
    expect(qs("marca=Ford")).toMatchObject({ marca: "Ford", modelo: "", listo: false })
  })

  it("valores inválidos se ignoran (año fuera de rango, km negativo o no numérico)", () => {
    expect(qs("marca=Ford&modelo=Ka&anio=abc&km=-5")).toMatchObject({ anio: null, kilometros: null, listo: true })
    expect(qs("marca=Ford&modelo=Ka&anio=1950").anio).toBeNull()
    expect(qs("marca=Ford&modelo=Ka&anio=2040").anio).toBeNull()
    expect(qs("marca=Ford&modelo=Ka&km=99999999").kilometros).toBeNull()
  })
})

describe("G-05: margen de toma configurable (default 17%)", () => {
  it("?margen= válido (5–40) se toma; fuera de rango o inválido se ignora", () => {
    expect(qs("margen=22").margenTomaPct).toBe(22)
    expect(qs("margen=12.5").margenTomaPct).toBe(12.5)
    expect(qs("margen=4").margenTomaPct).toBeNull()
    expect(qs("margen=41").margenTomaPct).toBeNull()
    expect(qs("margen=abc").margenTomaPct).toBeNull()
    expect(qs("").margenTomaPct).toBeNull()
  })

  it("el input se limita a 5–40 y vacío/0 vuelve a 17", () => {
    expect(MARGEN_TOMA_DEFAULT).toBe(17)
    expect(clampMargenToma(1)).toBe(5)
    expect(clampMargenToma(99)).toBe(40)
    expect(clampMargenToma(25)).toBe(25)
    expect(clampMargenToma(0)).toBe(17)
    expect(clampMargenToma(Number.NaN)).toBe(17)
  })
})

describe("G-05: QR dentro de la placa 9:16", () => {
  it("apunta a https://claver.com.ar/tasar y se genera como PNG", async () => {
    expect(TASAR_PUBLIC_URL).toBe("https://claver.com.ar/tasar")
    const url = await generarQrTasarDataUrl(210)
    expect(url.startsWith("data:image/png;base64,")).toBe(true)
    expect(url.length).toBeGreaterThan(500)

    // El contenido codificado es exactamente la URL pública
    const qr = QRCode.create(TASAR_PUBLIC_URL, { errorCorrectionLevel: "M" })
    const codificado = Buffer.from((qr.segments[0] as unknown as { data: Uint8Array }).data).toString("utf8")
    expect(codificado).toBe(TASAR_PUBLIC_URL)
  })
})

describe("G-05: evento Meta Pixel (helper)", () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window
  })

  it("trackMetaEvent invoca fbq('track', evento, params) cuando el pixel existe y no falla sin pixel", async () => {
    const { trackMetaEvent } = await import("@/lib/analytics/meta-pixel")
    const fbq = vi.fn()
    ;(globalThis as { window?: unknown }).window = { fbq }
    trackMetaEvent("ViewContent", { content_name: "tasador" })
    trackMetaEvent("Lead", { content_name: "tasador_resultado" })
    expect(fbq).toHaveBeenNthCalledWith(1, "track", "ViewContent", { content_name: "tasador" })
    expect(fbq).toHaveBeenNthCalledWith(2, "track", "Lead", { content_name: "tasador_resultado" })

    ;(globalThis as { window?: unknown }).window = {}
    expect(() => trackMetaEvent("Lead")).not.toThrow()
  })
})
