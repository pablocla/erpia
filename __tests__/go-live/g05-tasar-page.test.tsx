// @vitest-environment jsdom
/**
 * G-05 — comportamiento de /tasar al montar: ViewContent, auto-tasación por ?q=, Lead al resultado, margen por query.
 */
import { render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

let search = ""
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/tasar",
}))

import TasadorPublicoPage from "@/app/tasar/page"

const tasacion = {
  monedaPrincipal: "USD",
  medianaMercado: 10_000,
  minimoMercado: 9_000,
  maximoMercado: 11_000,
  precioVentaSugerido: 10_000,
  precioTomaSugerido: 8_300,
  cantidadComparables: 12,
  factorAjuste: 1,
  fuente: "mercadolibre_mla1744",
  comparables: [],
}

const fbq = vi.fn()
const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  ;(window as unknown as { fbq: typeof fbq }).fbq = fbq
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true, tasacion }) })
  global.fetch = fetchMock as unknown as typeof fetch
})

describe("G-05: /tasar", () => {
  it("dispara ViewContent al montar (sin query no tasa ni emite Lead)", async () => {
    search = ""
    render(<TasadorPublicoPage />)
    await waitFor(() => expect(fbq).toHaveBeenCalledWith("track", "ViewContent", { content_name: "tasador" }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(fbq).not.toHaveBeenCalledWith("track", "Lead", expect.anything())
  })

  it("?q=gol+2018 tasa automáticamente y emite Lead al completar", async () => {
    search = "q=gol+2018"
    render(<TasadorPublicoPage />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/public/tasar")
    expect(JSON.parse(init.body)).toMatchObject({ marca: "Volkswagen", modelo: "gol", anio: 2018 })
    await waitFor(() => expect(fbq).toHaveBeenCalledWith("track", "Lead", { content_name: "tasador_resultado" }))
  })

  it("?marca=&modelo=&anio=&km=&margen= completos tasan y aplican el margen (UI muestra -22%)", async () => {
    search = "marca=Toyota&modelo=Corolla&anio=2019&km=60000&margen=22"
    render(<TasadorPublicoPage />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      marca: "Toyota", modelo: "Corolla", anio: 2019, kilometros: 60000,
    })
    expect(await screen.findByText(/Base -22% para gastos y margen/)).toBeInTheDocument()
  })

  it("query incompleta (solo modelo desconocido) precarga el campo pero no tasa", async () => {
    search = "q=xyzmodelo"
    render(<TasadorPublicoPage />)
    await waitFor(() => expect((screen.getByLabelText(/Modelo/) as HTMLInputElement).value).toBe("xyzmodelo"))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("default de margen = 17% cuando no viene por query", async () => {
    search = "q=gol+2018"
    render(<TasadorPublicoPage />)
    expect(await screen.findByText(/Base -17% para gastos y margen/)).toBeInTheDocument()
  })
})
