import { describe, it, expect } from "vitest"
import { isPixelPath, getPixelPack } from "@/components/meta-pixel"
import { getSubSaasApp } from "@/lib/comercial/sub-saas-catalog"

describe("Meta Pixel allowlist (demo bar)", () => {
  it("incluye /claver/apps/gastronomia y /menu/*", () => {
    expect(isPixelPath("/claver/apps/gastronomia")).toBe(true)
    expect(isPixelPath("/menu/bar-demo")).toBe(true)
    expect(isPixelPath("/menu/42")).toBe(true)
    expect(getPixelPack("/claver/apps/gastronomia").contentId).toBe("pack.gastronomia")
    expect(getPixelPack("/menu/bar-demo").contentId).toBe("menu-qr")
  })

  it("no cambia el resto: rutas previas siguen, dashboard/menu raíz no", () => {
    for (const p of ["/software", "/f", "/f/servicios", "/claver/apps/pos", "/oficios", "/demo", "/demo/ferreteria", "/login/register"]) {
      expect(isPixelPath(p)).toBe(true)
    }
    expect(isPixelPath("/dashboard/hospitalidad")).toBe(false)
    expect(isPixelPath("/menu")).toBe(false)
    expect(isPixelPath("/claver/apps/menu-qr")).toBe(false)
    expect(getPixelPack("/software").contentId).toBe("ferreteria")
  })

  it("landing gastronomía linkea la carta demo viva", () => {
    expect(getSubSaasApp("gastronomia")?.publicDemoUrl).toBe("/menu/bar-demo?mesa=4")
  })
})
