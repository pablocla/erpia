/**
 * Ocultar ítems del sidebar POR TENANT (override explícito de la empresa).
 * FeatureEmpresa `nav_ocultar_paths` con activado=true y parametros.paths: string[].
 * Sin fila (todos los tenants salvo los que lo opten) → no se oculta nada.
 * Es solo navegación: no bloquea el acceso por URL.
 */
export const FEATURE_NAV_OCULTAR_PATHS = "nav_ocultar_paths"

export function parsearPathsOcultos(feature: unknown): string[] {
  if (!feature || typeof feature !== "object") return []
  const f = feature as { activado?: unknown; activa?: unknown; parametros?: { paths?: unknown } }
  if (f.activado !== true && f.activa !== true) return []
  const paths = f.parametros?.paths
  if (!Array.isArray(paths)) return []
  return paths.filter((p): p is string => typeof p === "string" && p.startsWith("/dashboard/") && p.length > "/dashboard/".length)
}

export function isHrefOcultoPorTenant(href: string | undefined, ocultos: readonly string[]): boolean {
  if (!href || ocultos.length === 0) return false
  const path = href.split("?")[0].replace(/\/+$/, "")
  return ocultos.some((p) => path === p || path.startsWith(`${p}/`))
}
