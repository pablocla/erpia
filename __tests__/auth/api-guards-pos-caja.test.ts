/**
 * G-03 — Gate de CI (corre en `npm test` / `npm run verify`): ningún handler bajo app/api/pos ni app/api/caja
 * puede omitir getAuthContext/withAuthAndTenant, y los handlers sensibles deben llevar requirePermiso.
 */
import { describe, it, expect } from "vitest"
// @ts-expect-error módulo .mjs compartido con scripts/audit-api-guards.mjs
import { auditGuardedRoutes, auditSource, extractHandlers, SENSITIVE_HANDLERS } from "../../scripts/lib/api-guard-audit.mjs"

describe("G-03 gate: guards en app/api/pos y app/api/caja", () => {
  it("todas las rutas reales tienen guard por handler", () => {
    const { scanned, violations } = auditGuardedRoutes()
    expect(scanned).toBeGreaterThan(20)
    expect(violations).toEqual([])
  })

  it("los handlers sensibles de CLV-06 están en la lista del gate", () => {
    expect(SENSITIVE_HANDLERS).toEqual(
      expect.arrayContaining([
        "pos/anular-venta:POST",
        "pos/devolucion:POST",
        "pos/cierre-z:POST",
        "caja/movimientos:POST",
      ]),
    )
  })

  it("detecta un handler sin guard (el gate falla de verdad)", () => {
    const v = auditSource("pos/nueva", `export async function POST(req) { return Response.json({}) }`)
    expect(v).toEqual(["pos/nueva POST: sin getAuthContext/withAuthAndTenant"])
  })

  it("audita por handler: GET protegido no tapa un POST abierto", () => {
    const src = `
      export async function GET(req) { const ctx = await getAuthContext(req); return Response.json(ctx) }
      export async function POST(req) { return Response.json({ abierto: true }) }
    `
    expect(extractHandlers(src).map((h: { method: string }) => h.method)).toEqual(["GET", "POST"])
    expect(auditSource("caja/x", src)).toEqual(["caja/x POST: sin getAuthContext/withAuthAndTenant"])
  })

  it("acepta withAuthAndTenant y exige requirePermiso en los sensibles", () => {
    const ok = `export const POST = withAuthAndTenant(async (req, auth) => { const d = requirePermiso(auth, "caja", "cerrar_caja"); return d })`
    expect(auditSource("caja/movimientos", ok)).toEqual([])
    const sinPermiso = `export const POST = withAuthAndTenant(async (req, auth) => Response.json({}))`
    expect(auditSource("caja/movimientos", sinPermiso)).toEqual(["caja/movimientos POST: handler sensible sin requirePermiso"])
  })
})
