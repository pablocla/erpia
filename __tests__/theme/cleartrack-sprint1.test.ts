import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { DEFAULT_TEMA_CONFIG, THEME_PRESETS } from "@/lib/theme/types"

describe("Sprint 1 — Upgrade visual estilo ClearTrack", () => {
  it("DEFAULT_TEMA_CONFIG aplica sidebar navy, Manrope, radius lg y cardStyle elevated", () => {
    expect(DEFAULT_TEMA_CONFIG.sidebarColor).toBe("dark")
    expect(DEFAULT_TEMA_CONFIG.displayFont).toBe("none")
    expect(DEFAULT_TEMA_CONFIG.cardStyle).toBe("elevated")
    expect(DEFAULT_TEMA_CONFIG.radius).toBe("lg")

    const cleartrack = THEME_PRESETS.find((p) => p.id === "cleartrack")
    expect(cleartrack).toBeDefined()
    expect(cleartrack?.config.sidebarColor).toBe("dark")
  })

  it("app/dashboard/page.tsx no usa hsl(var(--)) ni esconde el gráfico en Collapsible", () => {
    const pagePath = path.join(process.cwd(), "app", "dashboard", "page.tsx")
    const source = fs.readFileSync(pagePath, "utf8")

    expect(source).not.toContain("hsl(var(--")
    expect(source).not.toContain("<Collapsible")
    expect(source).not.toContain("<BuenDiaHome")
    expect(source).toContain("ChartContainer")
  })

  it("app/dashboard/layout.tsx evita Breadcrumbs duplicado y monta TrialBanner en sidebar", () => {
    const layoutPath = path.join(process.cwd(), "app", "dashboard", "layout.tsx")
    const source = fs.readFileSync(layoutPath, "utf8")

    expect(source).not.toContain("<Breadcrumbs")
    expect(source).toContain('<TrialBanner variant="sidebar"')
    expect(source).toContain("w-[15.5rem]")
  })
})
