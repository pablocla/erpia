/**
 * InfoGrid (referencia por modelo/año estilo InfoAuto) + Plantillas WhatsApp y Liquidaciones estilo Lucy (Álvaro Oroza).
 */

export interface InfoGridModelo {
  marca: string
  modelo: string
  version: string
  segmento: string
  moneda: "ARS" | "USD"
  precio0km: number
}

export const INFOGRID_CATALOGO: InfoGridModelo[] = [
  { marca: "Toyota", modelo: "Hilux", version: "SRX 4x4 AT", segmento: "Pick-up", moneda: "USD", precio0km: 56000 },
  { marca: "Toyota", modelo: "Corolla", version: "SEG 2.0 CVT", segmento: "Sedán", moneda: "USD", precio0km: 34500 },
  { marca: "Fiat", modelo: "Cronos", version: "Drive 1.3 GSE", segmento: "Sedán", moneda: "ARS", precio0km: 27500000 },
  { marca: "Volkswagen", modelo: "Amarok", version: "V6 Extreme", segmento: "Pick-up", moneda: "USD", precio0km: 58500 },
  { marca: "Volkswagen", modelo: "Polo", version: "Track 1.6 MSI", segmento: "Hatchback", moneda: "ARS", precio0km: 25800000 },
  { marca: "Ford", modelo: "Ranger", version: "XLS 4x4 AT", segmento: "Pick-up", moneda: "USD", precio0km: 52000 },
  { marca: "Peugeot", modelo: "208", version: "Allure 1.6", segmento: "Hatchback", moneda: "ARS", precio0km: 26400000 },
  { marca: "Chevrolet", modelo: "Onix", version: "LTZ 1.0T", segmento: "Hatchback", moneda: "ARS", precio0km: 26900000 },
  { marca: "Renault", modelo: "Kangoo", version: "Stepway 1.6", segmento: "Utilitario", moneda: "ARS", precio0km: 28900000 },
  { marca: "Honda", modelo: "HR-V", version: "EX-L CVT", segmento: "SUV", moneda: "USD", precio0km: 39000 },
]

export interface InfoGridAnioRow {
  anio: number
  valorReferencia: number
  valorTomaSugerido: number
  valorSalonSugerido: number
  depreciacionPct: number
  moneda: "ARS" | "USD"
}

// Depreciación acumulada progresiva por años de antigüedad en el mercado argentino
const DEPRECIACION_POR_EDAD = [0, 0.12, 0.19, 0.25, 0.31, 0.36, 0.41, 0.46, 0.51, 0.56]

export function getInfoGridPorModelo(
  marca: string,
  modelo: string,
  baseYear = 2026,
): InfoGridAnioRow[] {
  const item =
    INFOGRID_CATALOGO.find(
      (m) =>
        m.marca.toLowerCase() === marca.trim().toLowerCase() &&
        m.modelo.toLowerCase() === modelo.trim().toLowerCase(),
    ) ?? INFOGRID_CATALOGO[0]

  return DEPRECIACION_POR_EDAD.map((dep, idx) => {
    const anio = baseYear - idx
    const factor = 1 - dep
    const valorReferencia = Math.round(item.precio0km * factor)
    const valorSalonSugerido = Math.round(valorReferencia * 1.04)
    const valorTomaSugerido = Math.round(valorSalonSugerido * 0.83)
    return {
      anio,
      valorReferencia,
      valorTomaSugerido,
      valorSalonSugerido,
      depreciacionPct: Math.round(dep * 100),
      moneda: item.moneda,
    }
  })
}

/**
 * Consulta licencia oficial de InfoAuto solo si el usuario cargó credenciales corporativas en env.
 * Nunca inventa ni simula respuestas oficiales cuando no está configurada.
 */
export async function consultarInfoAutoSiConfigurado(params: {
  marca: string
  modelo: string
  anio: number
}): Promise<{ valor?: number; moneda?: string; fuente: string } | null> {
  const url = process.env.INFOAUTO_API_URL?.trim()
  const key = process.env.INFOAUTO_API_KEY?.trim()
  if (!url || !key) return null

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)
    const qs = new URLSearchParams({
      marca: params.marca,
      modelo: params.modelo,
      anio: String(params.anio),
    })
    const res = await fetch(`${url.replace(/\/$/, "")}/valuaciones?${qs}`, {
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
      },
    }).finally(() => clearTimeout(timeout))

    if (!res.ok) return null
    const data = (await res.json()) as { valor?: number; moneda?: string }
    if (!data?.valor) return null
    return { valor: Number(data.valor), moneda: data.moneda || "ARS", fuente: "infoauto_oficial" }
  } catch {
    return null
  }
}

export type LucyPlantillaKey = "ficha" | "permuta" | "financiacion" | "test_drive"

export const LUCY_WA_TEMPLATES: Record<LucyPlantillaKey, { label: string }> = {
  ficha: { label: "Ficha" },
  permuta: { label: "Pedir permuta" },
  financiacion: { label: "Financiación" },
  test_drive: { label: "Test drive" },
}

export function buildLucyQuickReplyUrl(params: {
  plantilla: LucyPlantillaKey
  telefono?: string | null
  clienteNombre: string
  agenciaNombre: string
  vehiculoLabel?: string
  precioTexto?: string
  vitrinaUrl?: string
}): string {
  const digits = (params.telefono ?? "").replace(/\D/g, "")
  const nombre = params.clienteNombre.trim() || "hola"
  const unidad = params.vehiculoLabel || "la unidad que consultaste"
  const precio = params.precioTexto ? ` (${params.precioTexto})` : ""
  const vitrina = params.vitrinaUrl ? `\nStock online: ${params.vitrinaUrl}` : ""

  let texto = ""
  switch (params.plantilla) {
    case "ficha":
      texto = `Hola ${nombre}! Soy de ${params.agenciaNombre}. Te paso los detalles de *${unidad}*${precio}. Documentación lista para transferir.${vitrina}`
      break
    case "permuta":
      texto = `Hola ${nombre}! De ${params.agenciaNombre}. Por *${unidad}*${precio} tomamos tu usado en parte de pago. Pasame marca, modelo, año, km y 3 fotos así te lo tasamos en el día.`
      break
    case "financiacion":
      texto = `Hola ${nombre}! De ${params.agenciaNombre}. Para *${unidad}*${precio} tenemos financiación con anticipo + cuotas fijas o UVA y toma de dólar. ¿Con qué anticipo contás aprox?`
      break
    case "test_drive":
      texto = `Hola ${nombre}! De ${params.agenciaNombre}. *${unidad}* sigue disponible en salón. ¿Qué día y horario te queda cómodo pasar a verlo y probarlo?`
      break
  }

  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/"
  return `${base}?text=${encodeURIComponent(texto)}`
}

export function calcularLiquidacionConsignacion(params: {
  precioVenta: number
  comisionPct: number
  comisionFija?: number
  gastosUnidad: number
}) {
  const precioVenta = Number(params.precioVenta || 0)
  const pct = Number(params.comisionPct || 0)
  const fija = Number(params.comisionFija || 0)
  const gastosUnidad = Number(params.gastosUnidad || 0)
  const comisionAgencia = Math.round((precioVenta * pct) / 100) + fija
  const netoConsignante = precioVenta - comisionAgencia - gastosUnidad
  return {
    precioVenta,
    comisionAgencia,
    gastosUnidad,
    netoConsignante,
  }
}

export function calcularRankingVendedores(
  operaciones: Array<{
    tipo: string
    precioCierre: number
    vendedorNombre?: string
    comisionVendedorMonto?: number
  }>,
) {
  const map = new Map<
    string,
    { vendedor: string; ventas: number; volumenTotal: number; comisionesTotal: number }
  >()

  for (const op of operaciones) {
    if (op.tipo !== "venta") continue
    const vendedor = op.vendedorNombre?.trim() || "Sin asignar"
    const prev = map.get(vendedor) ?? {
      vendedor,
      ventas: 0,
      volumenTotal: 0,
      comisionesTotal: 0,
    }
    prev.ventas += 1
    prev.volumenTotal += Number(op.precioCierre || 0)
    prev.comisionesTotal += Number(op.comisionVendedorMonto || 0)
    map.set(vendedor, prev)
  }

  return Array.from(map.values()).sort(
    (a, b) => b.ventas - a.ventas || b.volumenTotal - a.volumenTotal,
  )
}
