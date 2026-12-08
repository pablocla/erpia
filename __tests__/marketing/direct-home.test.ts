import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { metadata } from "@/app/page"
import { RUBROS_SIGNUP, resolveRubroSignup } from "@/lib/comercial/rubro-signup"
import { resolveActivarIntent } from "@/lib/comercial/activar-intent"

describe("Homepage comercial direccional (/)", () => {
  it("app/page.tsx exporta metadata comercial sin menciones a Energy, Infra, Blockchain ni Holding", () => {
    const title = typeof metadata.title === "string" ? metadata.title : ""
    const description = metadata.description ?? ""

    expect(title.toLowerCase()).toContain("claver")
    expect(description.toLowerCase()).toContain("arca")

    for (const forbidden of ["Energy", "Infra", "Blockchain", "Holding"]) {
      expect(title).not.toContain(forbidden)
      expect(description).not.toContain(forbidden)
    }
  })

  it("claver-direct-home.tsx incluye enlaces directos a demos, registro y compra, y evita clases prohibidas", () => {
    const filePath = path.join(process.cwd(), "components", "marketing", "claver-direct-home.tsx")
    const source = fs.readFileSync(filePath, "utf8")

    expect(source).toContain("/demo/concesionaria")
    expect(source).toContain("/demo/ferreteria")
    expect(source).toContain("/login/register?activar=pos.core")
    expect(source).toContain("/login/register?activar=pos.core&next=/dashboard/mi-plan")
    expect(source).not.toContain("bg-slate-950")
    expect(source).not.toContain("Holding")
  })

  it("RUBROS_SIGNUP resuelve concesionaria y ong_reprocann hacia sus dashboards", () => {
    const concesionaria = resolveRubroSignup("concesionaria")
    const reprocann = resolveRubroSignup("ong_reprocann")

    expect(concesionaria?.landingPath).toBe("/dashboard/concesionaria")
    expect(reprocann?.landingPath).toBe("/dashboard/ong-reprocann")

    const ids = RUBROS_SIGNUP.map((r) => r.id)
    expect(ids).toContain("concesionaria")
    expect(ids).toContain("ong_reprocann")

    const intentConcesionaria = resolveActivarIntent("concesionaria")
    const intentReprocann = resolveActivarIntent("ong_reprocann")

    expect(intentConcesionaria?.landingPath).toBe("/dashboard/concesionaria")
    expect(intentReprocann?.landingPath).toBe("/dashboard/ong-reprocann")
  })
})
