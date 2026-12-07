import { describe, it, expect, vi, beforeEach } from "vitest"

const mockPrisma = vi.hoisted(() => ({
  vehiculoConcesionaria: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  nicheMovimiento: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  empresa: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
}))

const mockMlFetch = vi.hoisted(() => vi.fn())
const mockObtenerCredenciales = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }))
vi.mock("@/lib/mercadolibre/mercadolibre-api", () => ({
  mlFetch: mockMlFetch,
}))
vi.mock("@/lib/integrations/credentials", () => ({
  obtenerCredencialesIntegracion: mockObtenerCredenciales,
}))

import {
  calcularDiasEnStock,
  calcularLegajoScore,
  calcularMargenUnidad,
  concesionariaService,
} from "@/lib/concesionaria/concesionaria-service"
import {
  buildMeliAutoPayload,
  publicarOActualizarVehiculoMeli,
  tasarVehiculoMercado,
} from "@/lib/concesionaria/meli-autos-service"

describe("ConcesionariaService + MeLi Autos + Tasador InfoAuto", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("calcula score de legajo 08, margen neto real con gastos y alerta > 60 días en stock", () => {
    const legajo = calcularLegajoScore({
      tiene08Firmado: true,
      tieneTitulo: true,
      tieneCedula: true,
      tieneInformeDominio: true,
      tieneVerificacionPolicial: false,
      tieneLibreDeudaMultas: false,
      tieneLibreDeudaPatentes: false,
      tieneVtv: false,
    })
    expect(legajo.completos).toBe(4)
    expect(legajo.total).toBe(8)
    expect(legajo.porcentaje).toBe(50)
    expect(legajo.listoTransferir).toBe(true)

    const margen = calcularMargenUnidad({
      precioToma: 17_000_000,
      precioVenta: 21_500_000,
      gastosTotal: 500_000,
      comisionVendedor: 430_000,
    })
    expect(margen.costoTotal).toBe(17_930_000)
    expect(margen.margenNeto).toBe(3_570_000)

    const viejo = calcularDiasEnStock(
      new Date("2026-09-01T00:00:00Z"),
      new Date("2026-12-07T00:00:00Z"),
    )
    expect(viejo.dias).toBeGreaterThanOrEqual(60)
    expect(viejo.alertaInmovilizado).toBe(true)
  })

  it("buildMeliAutoPayload arma aviso MLA1744 classified USD y ARS con atributos obligatorios", () => {
    const { payload, descriptionText } = buildMeliAutoPayload({
      vehiculo: {
        patente: "AF482KL",
        marca: "Toyota",
        modelo: "Hilux",
        anio: 2022,
        kilometros: 48000,
        precioVenta: 39500,
        observaciones: "Única mano",
      },
      ficha: {
        version: "SRX 4x4 AT",
        moneda: "USD",
        precioVentaUsd: 39500,
        combustible: "Diésel",
        transmision: "Automática",
        puertas: 4,
        fotos: ["https://cdn.example.com/hilux-1.jpg", "invalid-url"],
      },
      empresa: { nombre: "Agencia Oroza", direccion: "Av. Libertador 1000", telefono: "1144445555" },
    })

    expect(payload.category_id).toBe("MLA1744")
    expect(payload.buying_mode).toBe("classified")
    expect(payload.currency_id).toBe("USD")
    expect(payload.price).toBe(39500)
    expect(payload.pictures).toEqual([{ source: "https://cdn.example.com/hilux-1.jpg" }])
    expect(payload.attributes).toEqual(
      expect.arrayContaining([
        { id: "BRAND", value_name: "Toyota" },
        { id: "MODEL", value_name: "Hilux" },
        { id: "VEHICLE_YEAR", value_name: "2022" },
        { id: "KILOMETERS", value_name: "48000 km" },
        { id: "TRANSMISSION", value_name: "Automática" },
      ]),
    )
    expect(descriptionText).toContain("Toyota Hilux SRX 4x4 AT")
  })

  it("publicarOActualizarVehiculoMeli crea item + descripción vía mlFetch y guarda itemId en ficha", async () => {
    mockObtenerCredenciales.mockResolvedValue({
      row: null,
      credenciales: { accessToken: "ml-tok", sellerId: "998877" },
    })
    mockPrisma.vehiculoConcesionaria.findFirst.mockResolvedValue({
      id: 10,
      empresaId: 1,
      patente: "AG119TR",
      marca: "Fiat",
      modelo: "Cronos",
      anio: 2023,
      kilometros: 22500,
      precioVenta: 21_200_000,
      observaciones: "Excelente estado",
    })
    mockPrisma.nicheMovimiento.findMany.mockResolvedValue([])
    mockPrisma.empresa.findUnique.mockResolvedValue({
      id: 1,
      nombre: "Agencia Central",
      direccion: "Cabildo 2000",
      telefono: "1122334455",
    })
    mockMlFetch
      .mockResolvedValueOnce({
        id: "MLA1999888777",
        permalink: "https://auto.mercadolibre.com.ar/MLA-1999888777",
        status: "active",
      })
      .mockResolvedValueOnce({})
    mockPrisma.nicheMovimiento.create.mockResolvedValue({ id: 55 })

    const res = await publicarOActualizarVehiculoMeli(1, 10)

    expect(res.action).toBe("created")
    expect(res.meli?.itemId).toBe("MLA1999888777")
    expect(mockMlFetch).toHaveBeenNthCalledWith(
      1,
      1,
      "/items",
      expect.objectContaining({ method: "POST" }),
    )
    expect(mockMlFetch).toHaveBeenNthCalledWith(
      2,
      1,
      "/items/MLA1999888777/description",
      expect.objectContaining({ method: "POST" }),
    )
    expect(mockPrisma.nicheMovimiento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          categoria: "ficha_vehiculo",
          metadata: expect.objectContaining({
            meli: expect.objectContaining({ itemId: "MLA1999888777", status: "active" }),
          }),
        }),
      }),
    )
  })

  it("registrarOperacion con venta + permuta ingresa usado en preparacion, marca vendido y pausa MeLi", async () => {
    mockPrisma.vehiculoConcesionaria.findFirst
      .mockResolvedValueOnce({
        id: 10,
        empresaId: 1,
        patente: "AF482KL",
        marca: "Toyota",
        modelo: "Hilux",
        anio: 2022,
      })
      .mockResolvedValueOnce(null) // patente permuta no existe aún
      .mockResolvedValueOnce({
        id: 10,
        empresaId: 1,
        patente: "AF482KL",
        marca: "Toyota",
        modelo: "Hilux",
        anio: 2022,
      }) // loadVehiculoYFicha dentro de cambiarEstadoPublicacionMeli

    mockPrisma.vehiculoConcesionaria.create.mockResolvedValue({
      id: 11,
      patente: "AC100ZZ",
      marca: "Toyota",
      modelo: "Corolla",
      anio: 2019,
    })
    mockPrisma.nicheMovimiento.create.mockResolvedValue({ id: 90 })
    mockPrisma.vehiculoConcesionaria.update.mockResolvedValue({ id: 10, estado: "vendido" })
    mockPrisma.nicheMovimiento.findMany.mockResolvedValue([
      {
        id: 55,
        metadata: {
          vehiculoId: 10,
          meli: { itemId: "MLA1999888777", status: "active" },
        },
      },
    ])
    mockPrisma.empresa.findUnique.mockResolvedValue({ id: 1, nombre: "Agencia" })
    mockMlFetch.mockResolvedValueOnce({ id: "MLA1999888777", status: "paused" })
    mockPrisma.nicheMovimiento.update.mockResolvedValue({ id: 55 })

    const res = await concesionariaService.registrarOperacion(1, {
      vehiculoId: 10,
      tipo: "venta",
      compradorNombre: "Carlos Ruiz",
      moneda: "USD",
      precioCierre: 39000,
      permuta: {
        patente: "AC100ZZ",
        marca: "Toyota",
        modelo: "Corolla",
        anio: 2019,
        valorToma: 18500,
      },
    })

    expect(mockPrisma.vehiculoConcesionaria.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          patente: "AC100ZZ",
          estado: "preparacion",
          precioToma: 18500,
        }),
      }),
    )
    expect(mockPrisma.vehiculoConcesionaria.update).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { estado: "vendido" },
    })
    expect(mockMlFetch).toHaveBeenCalledWith(
      1,
      "/items/MLA1999888777",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ status: "paused" }) }),
    )
    expect(res.permuta?.patente).toBe("AC100ZZ")
  })

  it("tasarVehiculoMercado calcula mediana MLA1744, valor toma 83% y desvío InfoAuto", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          { id: "MLA1", title: "Toyota Hilux SRX 2021", price: 34000, currency_id: "USD", permalink: "https://ml/1" },
          { id: "MLA2", title: "Toyota Hilux SRX 2021", price: 36000, currency_id: "USD", permalink: "https://ml/2" },
          { id: "MLA3", title: "Toyota Hilux SRX 2021", price: 38000, currency_id: "USD", permalink: "https://ml/3" },
        ],
      }),
    }) as unknown as typeof fetch

    const res = await tasarVehiculoMercado(
      {
        marca: "Toyota",
        modelo: "Hilux",
        anio: 2021,
        kilometros: 75000,
        estadoEstetico: "bueno",
        valorInfoAutoManual: 35000,
      },
      mockFetch,
    )

    expect(res.monedaPrincipal).toBe("USD")
    expect(res.medianaMercado).toBe(36000)
    expect(res.precioVentaSugerido).toBe(36000)
    expect(res.precioTomaSugerido).toBe(Math.round(36000 * 0.83))
    expect(res.desvioVsInfoAutoPct).toBeCloseTo(2.9, 1)
  })
})
