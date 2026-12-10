/**
 * GB01 — el clasificador separa allowlist pública de privadas sin guard.
 * El gate de pos/caja sigue en api-guards-pos-caja.test.ts.
 */
import { describe, it, expect } from "vitest"
// @ts-expect-error módulo .mjs compartido con scripts/audit-api-guards.mjs
import {
  classifyApiRoutes,
  classifySource,
  matchPublicAllowlist,
  PUBLIC_ROUTE_ALLOWLIST,
} from "../../scripts/lib/api-guard-audit.mjs"

describe("GB01 clasificador de guards", () => {
  it("allowlistea health, login y el prefijo public/", () => {
    expect(matchPublicAllowlist("health")?.reason).toMatch(/Liveness/)
    expect(matchPublicAllowlist("auth/login")).toBeTruthy()
    expect(matchPublicAllowlist("auth/me")).toBeNull()
    expect(matchPublicAllowlist("auth/cambiar-password")).toBeNull()
    expect(matchPublicAllowlist("public/tasar")?.reason).toMatch(/pública/i)
    expect(matchPublicAllowlist("oficios/publico/[token]/pagar-sena")).toBeTruthy()
    expect(matchPublicAllowlist("ecommerce/checkout")).toBeNull()
    expect(matchPublicAllowlist("ecommerce/tienda")).toBeTruthy()
  })

  it("cada entrada de la allowlist tiene motivo", () => {
    expect(PUBLIC_ROUTE_ALLOWLIST.length).toBeGreaterThan(20)
    for (const item of PUBLIC_ROUTE_ALLOWLIST) {
      expect(item.route.length).toBeGreaterThan(0)
      expect(item.reason.length).toBeGreaterThan(8)
    }
  })

  it("una privada sin helper es P0; los helpers reales cuentan como guard", () => {
    expect(classifySource("afip/emitir-factura", "export async function POST() { return null }")).toMatchObject({
      kind: "unguarded",
      severity: "P0",
    })
    expect(classifySource("claver/tenants/[empresaId]", "await getClaverAnalystEmpresaContext(request, id)")).toMatchObject({
      kind: "guarded",
    })
    expect(classifySource("cron/dispatch", "const denied = requireCronAuth(request)")).toMatchObject({
      kind: "guarded",
    })
    expect(classifySource("v1/agents/caja/estado", "const ctx = await getAgentContext(req)")).toMatchObject({
      kind: "guarded",
    })
    expect(classifySource("claver-cliente/overview", "await getStakeholderContext(request)")).toMatchObject({
      kind: "guarded",
    })
    expect(classifySource("ops/worker/execute", "verifyWorkerSecret(request)")).toMatchObject({
      kind: "guarded",
    })
    expect(classifySource("health", "export async function GET() {}")).toMatchObject({ kind: "public" })
  })

  it("el árbol real no deja privadas P0/P1 sin guard", () => {
    const report = classifyApiRoutes()
    expect(report.scanned).toBeGreaterThan(100)
    expect(report.publicAllowlisted).toBeGreaterThan(0)
    expect(report.unguardedPrivate).toBe(0)
    expect(report.p0p1Unguarded).toBe(0)
    expect(report.unguardedRoutes).toEqual([])
  })
})
