import { prisma } from "@/lib/prisma"
import { mlFetch } from "@/lib/mercadolibre/mercadolibre-api"
import { obtenerCredencialesIntegracion } from "@/lib/integrations/credentials"
import {
  CONCESIONARIA_SKU,
  concesionariaService,
  normalizeFichaMeta,
  type FichaVehiculoMeta,
} from "./concesionaria-service"

export class MeliAutosError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = "MELI_AUTOS_ERROR",
  ) {
    super(message)
    this.name = "MeliAutosError"
  }
}

export interface TasacionComparable {
  id: string
  titulo: string
  precio: number
  moneda: string
  permalink: string
  thumbnail?: string
}

export interface TasacionResultado {
  monedaPrincipal: "ARS" | "USD"
  medianaMercado: number
  minimoMercado: number
  maximoMercado: number
  precioVentaSugerido: number
  precioTomaSugerido: number
  cantidadComparables: number
  factorAjuste: number
  valorInfoAutoManual?: number
  desvioVsInfoAutoPct?: number
  fuente: "mercadolibre_mla1744" | "manual_infoauto"
  comparables: TasacionComparable[]
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

/**
 * Tasador estilo InfoAuto: consulta comparables reales en Mercado Libre Autos (MLA1744),
 * filtra outliers y calcula precio sugerido de salón y toma ajustado por estado y km.
 */
export async function tasarVehiculoMercado(
  params: {
    marca: string
    modelo: string
    anio: number
    kilometros?: number
    estadoEstetico?: "excelente" | "bueno" | "regular"
    valorInfoAutoManual?: number
  },
  fetcher: typeof fetch = fetch,
): Promise<TasacionResultado> {
  const query = `${params.marca} ${params.modelo} ${params.anio}`.trim()
  let rawResults: Array<{
    id?: string
    title?: string
    price?: number
    currency_id?: string
    permalink?: string
    thumbnail?: string
  }> = []

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)
    const res = await fetcher(
      `https://api.mercadolibre.com/sites/MLA/search?category=MLA1744&q=${encodeURIComponent(query)}&limit=20`,
      { signal: controller.signal, headers: { Accept: "application/json" } },
    ).finally(() => clearTimeout(timeout))

    if (res.ok) {
      const json = (await res.json()) as { results?: typeof rawResults }
      if (Array.isArray(json.results)) {
        rawResults = json.results
      }
    }
  } catch {
    rawResults = []
  }

  const valid = rawResults.filter(
    (r) => typeof r.price === "number" && r.price > 0 && (r.currency_id === "ARS" || r.currency_id === "USD"),
  )

  const arsSamples = valid.filter((r) => r.currency_id === "ARS")
  const usdSamples = valid.filter((r) => r.currency_id === "USD")
  const chosen = usdSamples.length > arsSamples.length ? usdSamples : arsSamples
  const monedaPrincipal: "ARS" | "USD" = chosen === usdSamples && usdSamples.length > 0 ? "USD" : "ARS"

  const rawPrices = chosen.map((r) => Number(r.price)).sort((a, b) => a - b)
  // Filtrar outliers extremos (10% superior e inferior cuando hay >= 6 muestras)
  const trimmedPrices =
    rawPrices.length >= 6
      ? rawPrices.slice(Math.floor(rawPrices.length * 0.1), Math.ceil(rawPrices.length * 0.9))
      : rawPrices

  const medianaRaw = median(trimmedPrices)
  const baseReferencia = medianaRaw > 0 ? medianaRaw : Number(params.valorInfoAutoManual || 0)

  const estadoFactor =
    params.estadoEstetico === "excelente" ? 1.03 : params.estadoEstetico === "regular" ? 0.9 : 1.0

  const currentYear = new Date().getFullYear()
  const antiguedad = Math.max(1, currentYear - Number(params.anio || currentYear))
  const kmEsperados = antiguedad * 15_000
  const kmReales = Number(params.kilometros || kmEsperados)
  const deltaKmFactor = kmReales > kmEsperados * 1.35 ? 0.96 : kmReales < kmEsperados * 0.65 ? 1.02 : 1.0
  const factorAjuste = Math.round(estadoFactor * deltaKmFactor * 1000) / 1000

  const precioVentaSugerido = Math.round(baseReferencia * factorAjuste)
  const precioTomaSugerido = Math.round(precioVentaSugerido * 0.83)

  const valorInfo = Number(params.valorInfoAutoManual || 0)
  const desvioVsInfoAutoPct =
    valorInfo > 0 && medianaRaw > 0
      ? Math.round(((medianaRaw - valorInfo) / valorInfo) * 1000) / 10
      : undefined

  return {
    monedaPrincipal,
    medianaMercado: medianaRaw,
    minimoMercado: trimmedPrices[0] ?? 0,
    maximoMercado: trimmedPrices[trimmedPrices.length - 1] ?? 0,
    precioVentaSugerido,
    precioTomaSugerido,
    cantidadComparables: chosen.length,
    factorAjuste,
    valorInfoAutoManual: valorInfo > 0 ? valorInfo : undefined,
    desvioVsInfoAutoPct,
    fuente: chosen.length > 0 ? "mercadolibre_mla1744" : "manual_infoauto",
    comparables: chosen.slice(0, 6).map((c) => ({
      id: String(c.id ?? ""),
      titulo: String(c.title ?? ""),
      precio: Number(c.price ?? 0),
      moneda: String(c.currency_id ?? monedaPrincipal),
      permalink: String(c.permalink ?? ""),
      thumbnail: c.thumbnail,
    })),
  }
}

export function buildMeliAutoPayload(params: {
  vehiculo: {
    patente: string
    marca: string
    modelo: string
    anio: number
    kilometros: number
    precioVenta: number
    observaciones?: string | null
  }
  ficha?: Partial<FichaVehiculoMeta> | null
  empresa?: {
    nombre: string
    direccion?: string | null
    telefono?: string | null
  } | null
  listingType?: string
  categoryId?: string
}) {
  const { vehiculo, ficha, empresa } = params
  const currency: "ARS" | "USD" = ficha?.moneda === "USD" ? "USD" : "ARS"
  const price =
    currency === "USD"
      ? Number(ficha?.precioVentaUsd || vehiculo.precioVenta || 0)
      : Number(vehiculo.precioVenta || 0)

  const versionPart = ficha?.version ? ` ${ficha.version}` : ""
  const title = `${vehiculo.marca} ${vehiculo.modelo}${versionPart} ${vehiculo.anio}`
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)

  const attributes: Array<{ id: string; value_name: string }> = [
    { id: "BRAND", value_name: vehiculo.marca },
    { id: "MODEL", value_name: vehiculo.modelo },
    { id: "VEHICLE_YEAR", value_name: String(vehiculo.anio) },
    { id: "KILOMETERS", value_name: `${Number(vehiculo.kilometros || 0)} km` },
    { id: "DOORS", value_name: String(ficha?.puertas || "5") },
    { id: "FUEL_TYPE", value_name: ficha?.combustible || "Nafta" },
    { id: "TRANSMISSION", value_name: ficha?.transmision || "Manual" },
    { id: "ITEM_CONDITION", value_name: ficha?.condicion === "new" ? "Nuevo" : "Usado" },
  ]

  if (ficha?.color) attributes.push({ id: "COLOR", value_name: ficha.color })
  if (ficha?.motor) attributes.push({ id: "ENGINE", value_name: ficha.motor })
  if (ficha?.version) attributes.push({ id: "TRIM", value_name: ficha.version })

  const pictures = (ficha?.fotos ?? [])
    .map((url) => url.trim())
    .filter((url) => /^https?:\/\//i.test(url))
    .slice(0, 12)
    .map((source) => ({ source }))

  const payload = {
    title,
    category_id: params.categoryId || "MLA1744",
    price,
    currency_id: currency,
    available_quantity: 1,
    buying_mode: "classified",
    listing_type_id: params.listingType || ficha?.meli?.listingType || "gold_special",
    condition: ficha?.condicion === "new" ? "new" : "used",
    seller_custom_field: vehiculo.patente,
    pictures,
    attributes,
    location: {
      address_line: empresa?.direccion || "Consultar ubicación",
      country: { id: "AR" },
    },
    seller_contact: {
      contact: empresa?.nombre || "Agencia",
      phone: empresa?.telefono || "",
    },
  }

  const descriptionText = [
    `${vehiculo.marca} ${vehiculo.modelo}${versionPart} — Año ${vehiculo.anio}`,
    `Kilometraje: ${Number(vehiculo.kilometros || 0).toLocaleString("es-AR")} km`,
    `Combustible: ${ficha?.combustible || "Nafta"} · Transmisión: ${ficha?.transmision || "Manual"}`,
    ficha?.color ? `Color: ${ficha.color}` : "",
    vehiculo.observaciones ? `\nDetalles:\n${vehiculo.observaciones}` : "",
    "\nAceptamos permutas y financiación. Documentación al día lista para transferir.",
    empresa?.nombre ? `\n${empresa.nombre}${empresa.telefono ? ` · Tel: ${empresa.telefono}` : ""}` : "",
  ]
    .filter(Boolean)
    .join("\n")

  return { payload, descriptionText }
}

async function loadVehiculoYFicha(empresaId: number, vehiculoId: number) {
  const [vehiculo, fichas, empresa] = await Promise.all([
    prisma.vehiculoConcesionaria.findFirst({ where: { id: vehiculoId, empresaId } }),
    prisma.nicheMovimiento.findMany({
      where: { empresaId, appSku: CONCESIONARIA_SKU, categoria: "ficha_vehiculo" },
    }),
    prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { id: true, nombre: true, direccion: true, telefono: true },
    }),
  ])

  if (!vehiculo) {
    throw new MeliAutosError("Vehículo no encontrado", 404, "VEHICULO_NO_ENCONTRADO")
  }

  const fichaRow = fichas.find(
    (f) => Number((f.metadata as Record<string, unknown> | null)?.vehiculoId) === vehiculo.id,
  )
  const ficha = normalizeFichaMeta(
    vehiculo.id,
    (fichaRow?.metadata as Partial<FichaVehiculoMeta> | null) ?? undefined,
  )

  return { vehiculo, ficha, empresa }
}

export async function publicarOActualizarVehiculoMeli(
  empresaId: number,
  vehiculoId: number,
  opts?: { listingType?: string; categoryId?: string },
) {
  const { credenciales } = await obtenerCredencialesIntegracion(empresaId, "mercado_libre")
  if (!credenciales.accessToken || !credenciales.sellerId) {
    throw new MeliAutosError(
      "Conectá tu cuenta de Mercado Libre desde Integraciones para publicar vehículos automáticamente.",
      400,
      "MERCADO_LIBRE_NO_CONFIGURADO",
    )
  }

  const { vehiculo, ficha, empresa } = await loadVehiculoYFicha(empresaId, vehiculoId)
  const { payload, descriptionText } = buildMeliAutoPayload({
    vehiculo: {
      ...vehiculo,
      precioVenta: Number(vehiculo.precioVenta || 0),
    },
    ficha,
    empresa,
    listingType: opts?.listingType,
    categoryId: opts?.categoryId,
  })

  if (!payload.price || payload.price <= 0) {
    throw new MeliAutosError("Cargá un precio de venta mayor a 0 antes de publicar en Mercado Libre.", 400, "PRECIO_REQUERIDO")
  }

  const syncedAt = new Date().toISOString()

  try {
    if (ficha.meli?.itemId) {
      const updated = await mlFetch<{ id: string; permalink?: string; status?: string }>(
        empresaId,
        `/items/${ficha.meli.itemId}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: payload.title,
            price: payload.price,
            currency_id: payload.currency_id,
            ...(payload.pictures.length > 0 ? { pictures: payload.pictures } : {}),
            attributes: payload.attributes,
          }),
        },
      )

      const meliMeta: FichaVehiculoMeta["meli"] = {
        itemId: updated.id || ficha.meli.itemId,
        permalink: updated.permalink || ficha.meli.permalink,
        status: updated.status || ficha.meli.status || "active",
        listingType: payload.listing_type_id,
        syncedAt,
        lastError: undefined,
      }
      await concesionariaService.upsertFichaVehiculo(empresaId, vehiculoId, { meli: meliMeta })
      return { action: "updated" as const, meli: meliMeta }
    }

    const created = await mlFetch<{ id: string; permalink?: string; status?: string }>(
      empresaId,
      "/items",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    )

    try {
      await mlFetch(empresaId, `/items/${created.id}/description`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plain_text: descriptionText }),
      })
    } catch {
      /* descripción opcional si el ítem se creó */
    }

    const meliMeta: FichaVehiculoMeta["meli"] = {
      itemId: created.id,
      permalink: created.permalink,
      status: created.status || "active",
      listingType: payload.listing_type_id,
      syncedAt,
      lastError: undefined,
    }
    await concesionariaService.upsertFichaVehiculo(empresaId, vehiculoId, { meli: meliMeta })
    return { action: "created" as const, meli: meliMeta }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Error al comunicarse con Mercado Libre"
    await concesionariaService.upsertFichaVehiculo(empresaId, vehiculoId, {
      meli: {
        ...(ficha.meli ?? {}),
        lastError: msg,
        syncedAt,
      },
    })
    throw new MeliAutosError(msg, 502, "MELI_API_ERROR")
  }
}

export async function cambiarEstadoPublicacionMeli(
  empresaId: number,
  vehiculoId: number,
  status: "active" | "paused" | "closed",
) {
  const { ficha } = await loadVehiculoYFicha(empresaId, vehiculoId)
  if (!ficha.meli?.itemId) {
    throw new MeliAutosError("Este vehículo todavía no tiene una publicación vinculada en Mercado Libre.", 400, "SIN_ITEM_MELI")
  }

  const updated = await mlFetch<{ id: string; status?: string; permalink?: string }>(
    empresaId,
    `/items/${ficha.meli.itemId}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    },
  )

  const meliMeta: FichaVehiculoMeta["meli"] = {
    ...ficha.meli,
    status: updated.status || status,
    permalink: updated.permalink || ficha.meli.permalink,
    syncedAt: new Date().toISOString(),
    lastError: undefined,
  }
  await concesionariaService.upsertFichaVehiculo(empresaId, vehiculoId, { meli: meliMeta })
  return { status: meliMeta.status, meli: meliMeta }
}

export async function sincronizarSalonEnMeli(empresaId: number, listingType?: string) {
  const vehiculos = await prisma.vehiculoConcesionaria.findMany({
    where: { empresaId, activo: true, estado: "salon" },
    orderBy: { createdAt: "desc" },
  })

  let publicados = 0
  let actualizados = 0
  const errores: Array<{ vehiculoId: number; patente: string; error: string }> = []

  for (const v of vehiculos) {
    if (Number(v.precioVenta || 0) <= 0) continue
    try {
      const res = await publicarOActualizarVehiculoMeli(empresaId, v.id, { listingType })
      if (res.action === "created") publicados++
      else actualizados++
    } catch (err) {
      errores.push({
        vehiculoId: v.id,
        patente: v.patente,
        error: err instanceof Error ? err.message : "Error desconocido",
      })
    }
  }

  return { publicados, actualizados, errores }
}
