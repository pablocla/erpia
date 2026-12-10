#!/usr/bin/env node
/**
 * Sprint 7 — Audita rutas API sin getAuthContext / withAuthAndTenant.
 * Falla CI si hay rutas legacy críticas sin guard.
 *
 * G-03 (CLV-06 fase 2): app/api/pos y app/api/caja se auditan SIEMPRE en modo estricto y por handler
 * (scripts/lib/api-guard-audit.mjs): falla (exit 1) si un handler omite getAuthContext/withAuthAndTenant
 * o si un handler sensible (anular-venta, devolucion, cierre-z, caja/movimientos…) omite requirePermiso.
 */

import { join } from "path"
import { auditGuardedRoutes, classifyApiRoutes } from "./lib/api-guard-audit.mjs"

const ROOT = join(process.cwd(), "app", "api")
const report = classifyApiRoutes(ROOT)

console.log(`API routes scanned: ${report.scanned}`)
console.log(`Public allowlisted: ${report.publicAllowlisted}`)
console.log(`Unguarded private: ${report.unguardedPrivate}`)
console.log(`P0/P1 unguarded: ${report.p0p1Unguarded}`)

// G-03: pos/ y caja/ → estricto siempre, por handler
const posCaja = auditGuardedRoutes(ROOT)
console.log(`pos/ + caja/ routes audited per handler: ${posCaja.scanned}`)
if (posCaja.violations.length > 0) {
  console.error("\nP0 — handlers de pos/caja sin guard (G-03):")
  for (const v of posCaja.violations) console.error(`  - ${v}`)
  process.exit(1)
}

if (report.unguardedRoutes.length > 0) {
  console.error("\nP0/P1 — rutas privadas sin guard ni allowlist:")
  for (const item of report.unguardedRoutes) console.error(`  - [${item.severity}] ${item.route}`)
}

if (report.p0p1Unguarded > 0) {
  process.exit(1)
}

console.log("\nAudit passed (pos/caja guards OK; P0/P1 unguarded = 0).")
