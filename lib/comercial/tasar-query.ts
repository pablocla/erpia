/**
 * /tasar — helpers puros (G-05 / CLV-07 polish):
 *  - `?q=gol+2018` y `?marca=&modelo=&anio=&km=&margen=` → datos de tasación validados.
 *  - Margen de toma configurable (default 17%, rango 5–40).
 *  - QR de la placa 9:16 → https://claver.com.ar/tasar.
 */
import QRCode from "qrcode"

export const TASAR_PUBLIC_URL = "https://claver.com.ar/tasar"
export const MARGEN_TOMA_DEFAULT = 17
export const MARGEN_TOMA_MIN = 5
export const MARGEN_TOMA_MAX = 40
export const ANIO_MIN = 1980
export const KM_MAX = 2_000_000

export interface TasarQuery {
  marca: string
  modelo: string
  /** null = no vino o es inválido (el llamador usa su default) */
  anio: number | null
  kilometros: number | null
  /** null = no vino o fuera de rango 5–40 */
  margenTomaPct: number | null
  /** true si hay marca y modelo → se puede disparar la tasación automáticamente */
  listo: boolean
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()

const MARCAS = [
  "Toyota", "Volkswagen", "Fiat", "Ford", "Chevrolet", "Peugeot", "Renault", "Citroën", "Honda", "Nissan",
  "Jeep", "Hyundai", "Kia", "Mercedes-Benz", "BMW", "Audi", "Suzuki", "Mitsubishi", "Chery", "Ram", "Mazda",
]
const ALIAS_MARCA: Record<string, string> = {
  vw: "Volkswagen",
  volks: "Volkswagen",
  chevy: "Chevrolet",
  citroen: "Citroën",
  mercedes: "Mercedes-Benz",
  benz: "Mercedes-Benz",
}
const MARCA_POR_NOMBRE: Record<string, string> = {
  ...Object.fromEntries(MARCAS.map((m) => [norm(m), m])),
  ...ALIAS_MARCA,
}

/** Modelos populares del mercado argentino → marca (un solo token, sin acentos). */
const MODELOS: Record<string, string[]> = {
  Volkswagen: ["gol", "polo", "virtus", "vento", "amarok", "saveiro", "fox", "suran", "up", "taos", "nivus", "tcross", "t-cross", "tiguan", "golf", "bora", "passat", "voyage", "crossfox", "surán"],
  Toyota: ["corolla", "hilux", "etios", "yaris", "rav4", "sw4", "camry", "prius", "corolla-cross"],
  Fiat: ["cronos", "palio", "uno", "argo", "mobi", "siena", "strada", "toro", "fiorino", "pulse", "fastback", "punto", "idea", "500", "doblo", "doblò"],
  Chevrolet: ["onix", "cruze", "prisma", "tracker", "s10", "spin", "classic", "corsa", "meriva", "agile", "celta", "montana", "cobalt", "joy", "aveo", "captiva", "equinox"],
  Ford: ["ka", "fiesta", "focus", "ecosport", "ranger", "kuga", "mondeo", "territory", "maverick", "bronco", "escape", "transit"],
  Renault: ["sandero", "logan", "duster", "kwid", "clio", "kangoo", "fluence", "captur", "alaskan", "oroch", "megane", "symbol", "stepway", "koleos"],
  Peugeot: ["208", "308", "408", "2008", "3008", "5008", "206", "207", "partner", "expert", "307"],
  "Citroën": ["c3", "c4", "cactus", "berlingo", "c3-aircross", "aircross", "picasso", "c5"],
  Honda: ["civic", "hr-v", "hrv", "fit", "city", "cr-v", "crv", "wr-v", "accord"],
  Nissan: ["sentra", "versa", "kicks", "frontier", "march", "note", "tiida", "x-trail", "xtrail", "np300"],
  Jeep: ["renegade", "compass", "commander", "wrangler", "cherokee", "gladiator"],
  Hyundai: ["tucson", "creta", "i10", "i20", "santa-fe", "elantra", "hb20"],
  Kia: ["sportage", "picanto", "rio", "cerato", "sorento", "seltos", "soul"],
  Suzuki: ["swift", "vitara", "jimny", "baleno", "fun"],
  Mitsubishi: ["l200", "outlander", "asx", "eclipse"],
  Ram: ["1500", "2500", "rampage"],
}
const MARCA_POR_MODELO: Record<string, string> = {}
for (const [marca, modelos] of Object.entries(MODELOS)) {
  for (const m of modelos) MARCA_POR_MODELO[norm(m)] = marca
}

const esAnioToken = (t: string, maxAnio: number) => /^(19|20)\d{2}$/.test(t) && Number(t) >= ANIO_MIN && Number(t) <= maxAnio

function anioValido(raw: string | null | undefined, maxAnio: number): number | null {
  if (raw == null || raw.trim() === "") return null
  const n = Number(raw)
  return Number.isInteger(n) && n >= ANIO_MIN && n <= maxAnio ? n : null
}

function numeroEnRango(raw: string | null | undefined, min: number, max: number): number | null {
  if (raw == null || raw.trim() === "") return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}

/** Interpreta `q` libre: "gol 2018", "toyota corolla 2020", "vw gol trend 2016", "corolla". */
export function parseTasarQ(raw: string | null | undefined, maxAnio = new Date().getFullYear() + 1): {
  marca: string
  modelo: string
  anio: number | null
} {
  const tokens = (raw ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 8)
  if (tokens.length === 0) return { marca: "", modelo: "", anio: null }

  let anio: number | null = null
  const last = tokens[tokens.length - 1]
  if (tokens.length >= 2 && esAnioToken(last, maxAnio)) {
    const resto = tokens.slice(0, -1)
    // "peugeot 2008": si lo único que queda es una marca, 2008 es el modelo, no el año
    const soloMarca = resto.length === 1 && MARCA_POR_NOMBRE[norm(resto[0])] !== undefined
    if (!soloMarca) {
      anio = Number(last)
      tokens.pop()
    }
  }

  const primera = MARCA_POR_NOMBRE[norm(tokens[0])]
  if (primera && tokens.length >= 2) return { marca: primera, modelo: tokens.slice(1).join(" "), anio }

  // Sin marca explícita: deducirla del modelo conocido ("gol", "corolla", "onix"…)
  for (const t of tokens) {
    const marca = MARCA_POR_MODELO[norm(t)]
    if (marca) return { marca, modelo: tokens.join(" "), anio }
  }

  // Marca desconocida pero "marca modelo": se asume que el primer token es la marca
  if (tokens.length >= 2) return { marca: tokens[0], modelo: tokens.slice(1).join(" "), anio }

  // Un solo token que no es modelo conocido: no se adivina la marca (el usuario la elige)
  return { marca: "", modelo: tokens[0], anio }
}

/** Querystring → datos de tasación. `get` = `(k) => searchParams.get(k)`. */
export function parseTasarQuery(get: (key: string) => string | null, maxAnio = new Date().getFullYear() + 1): TasarQuery {
  const q = parseTasarQ(get("q"), maxAnio)
  const marcaParam = (get("marca") ?? "").trim().slice(0, 60)
  const modeloParam = (get("modelo") ?? "").trim().slice(0, 80)

  const marca = marcaParam ? (MARCA_POR_NOMBRE[norm(marcaParam)] ?? marcaParam) : q.marca
  const modelo = modeloParam || q.modelo
  const anio = anioValido(get("anio"), maxAnio) ?? q.anio
  const kilometros = numeroEnRango(get("km"), 0, KM_MAX)
  const margenTomaPct = numeroEnRango(get("margen"), MARGEN_TOMA_MIN, MARGEN_TOMA_MAX)

  return { marca, modelo, anio, kilometros, margenTomaPct, listo: Boolean(marca && modelo) }
}

/** Margen ingresado en el input: se limita a 5–40; vacío o inválido vuelve al default (17). */
export function clampMargenToma(raw: number): number {
  if (!Number.isFinite(raw) || raw === 0) return MARGEN_TOMA_DEFAULT
  return Math.max(MARGEN_TOMA_MIN, Math.min(MARGEN_TOMA_MAX, raw))
}

/** QR (data URL PNG) que apunta a https://claver.com.ar/tasar, para dibujar dentro de la placa 1080×1920. */
export function generarQrTasarDataUrl(width = 210): Promise<string> {
  return QRCode.toDataURL(TASAR_PUBLIC_URL, {
    width,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0b1530", light: "#ffffff" },
  })
}
