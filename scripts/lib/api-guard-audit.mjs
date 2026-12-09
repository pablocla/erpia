/**
 * G-03 — Auditoría por HANDLER de rutas bajo app/api/pos y app/api/caja.
 * Regla: cada handler HTTP (GET/POST/PUT/PATCH/DELETE…) debe autenticar con getAuthContext o withAuthAndTenant.
 * Además, los handlers sensibles de CLV-06 deben exigir requirePermiso.
 * Lo usan scripts/audit-api-guards.mjs (CI) y __tests__/auth/api-guards-pos-caja.test.ts (npm test).
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, relative } from "node:path"

export const AUTH_GUARDS = ["getAuthContext", "withAuthAndTenant"]
export const PERMISO_GUARD = "requirePermiso"
export const GUARDED_PREFIXES = ["pos", "caja"]

/** `ruta relativa a app/api` + método → requiere además requirePermiso (CLV-06 + G-03). */
export const SENSITIVE_HANDLERS = [
  "pos/anular-venta:POST",
  "pos/devolucion:POST",
  "pos/cierre-z:POST",
  "caja/movimientos:POST",
  "pos/descuento-config:PUT",
]

const METHODS = "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS"

export function walkRoutes(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walkRoutes(p, acc)
    else if (name === "route.ts" || name === "route.js" || name === "route.tsx") acc.push(p)
  }
  return acc
}

/** Devuelve [{ method, source }] con el bloque de código de cada handler exportado. */
export function extractHandlers(src) {
  const re = new RegExp(
    `export\\s+(?:async\\s+function\\s+(${METHODS})\\b|function\\s+(${METHODS})\\b|const\\s+(${METHODS})\\s*=)`,
    "g",
  )
  const found = []
  let m
  while ((m = re.exec(src))) found.push({ method: m[1] || m[2] || m[3], start: m.index })
  return found.map((h, i) => ({ method: h.method, source: src.slice(h.start, found[i + 1]?.start ?? src.length) }))
}

/** Revisa un archivo. `rel` = ruta relativa a app/api sin /route.ts (p. ej. "pos/venta"). */
export function auditSource(rel, src) {
  const violations = []
  const handlers = extractHandlers(src)
  if (handlers.length === 0) {
    violations.push(`${rel}: sin handlers HTTP exportados reconocibles`)
  }
  for (const h of handlers) {
    if (!AUTH_GUARDS.some((g) => h.source.includes(g))) {
      violations.push(`${rel} ${h.method}: sin getAuthContext/withAuthAndTenant`)
    }
    if (SENSITIVE_HANDLERS.includes(`${rel}:${h.method}`) && !h.source.includes(PERMISO_GUARD)) {
      violations.push(`${rel} ${h.method}: handler sensible sin requirePermiso`)
    }
  }
  return violations
}

export function auditGuardedRoutes(apiRoot = join(process.cwd(), "app", "api")) {
  const violations = []
  let scanned = 0
  for (const prefix of GUARDED_PREFIXES) {
    let files = []
    try {
      files = walkRoutes(join(apiRoot, prefix))
    } catch {
      continue
    }
    for (const file of files) {
      scanned++
      const rel = relative(apiRoot, file).replace(/\\/g, "/").replace(/\/route\.(ts|tsx|js)$/, "")
      violations.push(...auditSource(rel, readFileSync(file, "utf8")))
    }
  }
  // las rutas sensibles tienen que existir: si se renombran/borran, el gate avisa en vez de pasar en silencio
  for (const key of SENSITIVE_HANDLERS) {
    const [rel] = key.split(":")
    try {
      statSync(join(apiRoot, rel))
    } catch {
      violations.push(`${key}: ruta sensible inexistente (¿renombrada?)`)
    }
  }
  return { scanned, violations }
}
