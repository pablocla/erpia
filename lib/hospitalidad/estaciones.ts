/**
 * Estación de preparación (barra / cocina / postres / parrilla) DERIVADA de datos
 * persistidos: el nombre de la Categoría del producto (y de su categoría padre).
 * No hay estado en memoria: el KDS la recalcula en cada lectura desde la DB.
 * Reutiliza el mapa de lib/hospitalidad/ruteo-comandas-service.ts.
 */
import { clasificarEstacionItem, type EstacionComanda } from "./ruteo-comandas-service"

export const ESTACIONES: readonly EstacionComanda[] = ["barra", "cocina", "postres", "parrilla"] as const

export const NOMBRE_ESTACION: Record<EstacionComanda, string> = {
  barra: "Barra",
  cocina: "Cocina",
  postres: "Postres",
  parrilla: "Parrilla",
}

const PALABRAS: Array<[RegExp, EstacionComanda]> = [
  [/cervez|birra|pinta|trago|coctel|cocktail|vino|bebida|gaseosa|cafe|aperitivo|barra/, "barra"],
  [/postre|helado/, "postres"],
  [/parrilla|carne|achura/, "parrilla"],
]

function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
}

export function esEstacion(v: unknown): v is EstacionComanda {
  return typeof v === "string" && (ESTACIONES as readonly string[]).includes(v)
}

/** Deriva la estación de una categoría (nombre) con fallback a la categoría padre; default cocina. */
export function estacionDeCategoria(
  categoria?: { nombre: string; parent?: { nombre: string } | null } | null,
): EstacionComanda {
  const candidatos = [categoria?.nombre, categoria?.parent?.nombre].filter((x): x is string => Boolean(x))
  for (const raw of candidatos) {
    const n = normalizar(raw)
    const exacta = clasificarEstacionItem({ nombre: "", cantidad: 1, categoria: n })
    if (exacta !== "cocina") return exacta
    const singular = clasificarEstacionItem({ nombre: "", cantidad: 1, categoria: n.replace(/e?s$/, "") })
    if (singular !== "cocina") return singular
    for (const [re, est] of PALABRAS) if (re.test(n)) return est
  }
  return "cocina"
}
