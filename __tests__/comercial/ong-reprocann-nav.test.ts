import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { normalizeRubroValue } from "@/lib/onboarding/onboarding-ia"
import { getSidebarAllowlist } from "@/lib/comercial/sidebar-rubro-filter"
import { DASHBOARD_SIDEBAR_MODULOS } from "@/lib/dashboard/sidebar-modules"
import { ordenarModulosPorRubro } from "@/lib/dashboard/sidebar-filters"

describe("ONG REPROCANN & Cultivo Regulado navigation", () => {
  it("normalizeRubroValue mapea ong_reprocann y reprocann a agro_cannabis", () => {
    expect(normalizeRubroValue("ong_reprocann")).toBe("agro_cannabis")
    expect(normalizeRubroValue("reprocann")).toBe("agro_cannabis")
  })

  it("getSidebarAllowlist incluye toda la trazabilidad ONG REPROCANN y excluye Fiado y POS", () => {
    const allowlist = getSidebarAllowlist({
      rubro: "agro_cannabis",
      industryId: "agro_cannabis",
      modoLite: "completo",
      presentMode: false,
      isAdmin: true,
    })

    expect(allowlist).not.toBeNull()
    expect(allowlist).toEqual(
      expect.arrayContaining([
        "/dashboard/agro/cannabis",
        "/dashboard/agro/cannabis/ciclos",
        "/dashboard/agro/cannabis/insumos",
        "/dashboard/agro/cannabis/aplicaciones",
        "/dashboard/agro/cannabis/suelo",
        "/dashboard/ong-reprocann",
      ]),
    )
    expect(allowlist).not.toContain("/dashboard/fiado")
    expect(allowlist).not.toContain("/dashboard/pos")
  })

  it("DASHBOARD_SIDEBAR_MODULOS expone sección ONG REPROCANN & Cultivo primera para agro_cannabis", () => {
    const ongSection = DASHBOARD_SIDEBAR_MODULOS.find(
      (s) => s.label === "ONG REPROCANN & Cultivo",
    )
    expect(ongSection).toBeDefined()
    expect(ongSection?.items.map((i) => i.href)).toEqual([
      "/dashboard/agro/cannabis",
      "/dashboard/ong-reprocann",
      "/dashboard/agro/cannabis/ciclos",
      "/dashboard/agro/cannabis/insumos",
      "/dashboard/agro/cannabis/aplicaciones",
      "/dashboard/agro/cannabis/suelo",
    ])
    for (const item of ongSection!.items) {
      expect(item.allowedRubros).toEqual(["agro_cannabis"])
    }

    const ordered = ordenarModulosPorRubro(DASHBOARD_SIDEBAR_MODULOS, "agro_cannabis")
    expect(ordered[0]?.label).toBe("ONG REPROCANN & Cultivo")
  })

  it("provisionIndustryDemo resetea modoLite a completo antes de aplicar hooks", () => {
    const filePath = path.join(process.cwd(), "lib", "comercial", "industry-demo-service.ts")
    const source = fs.readFileSync(filePath, "utf8")
    expect(source).toContain('modoLite: "completo"')
  })
})
