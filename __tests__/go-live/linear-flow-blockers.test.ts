import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { resolveRubroSignup } from "@/lib/comercial/rubro-signup"

describe("Go-live linear flow blockers regression", () => {
  it("concesionaria y ong_reprocann se registran con modoLite completo (sin caer en Confirmá turnos)", () => {
    expect(resolveRubroSignup("concesionaria")?.modoLite).toBe("completo")
    expect(resolveRubroSignup("ong_reprocann")?.modoLite).toBe("completo")
  })

  it("DemoConversionBanner lee s.user y linkea con ?activar=", () => {
    const filePath = path.join(process.cwd(), "components", "dashboard", "demo-conversion-banner.tsx")
    const source = fs.readFileSync(filePath, "utf8")

    expect(source).toContain("useAuthStore((s) => s.user)")
    expect(source).not.toContain("s.usuario")
    expect(source).toContain("/login/register?activar=")
  })

  it("agenda y agenda-publica usan duracionMinutos: durationMinutos sin ReferenceError", () => {
    const agendaPath = path.join(process.cwd(), "app", "api", "agenda", "route.ts")
    const publicaPath = path.join(process.cwd(), "app", "api", "agenda-publica", "[empresaId]", "route.ts")

    expect(fs.readFileSync(agendaPath, "utf8")).toContain("duracionMinutos: durationMinutos")
    expect(fs.readFileSync(publicaPath, "utf8")).toContain("duracionMinutos: durationMinutos")
  })

  it("cheques bulk-action usa activo: true y cuentaBancariaId según Prisma", () => {
    const filePath = path.join(process.cwd(), "app", "api", "bancos", "cheques", "bulk-action", "route.ts")
    const source = fs.readFileSync(filePath, "utf8")

    expect(source).toContain("activo: true")
    expect(source).not.toContain("activa: true")
    expect(source).toContain("cuentaBancariaId: cuenta.id")
    expect(source).not.toContain("cuentaId:")
  })

  it("signup usa claver.com.ar y espera syncPipelineFromEvent para no cortar el aviso en serverless", () => {
    const filePath = path.join(process.cwd(), "app", "api", "auth", "signup", "route.ts")
    const source = fs.readFileSync(filePath, "utf8")

    expect(source).toContain("https://claver.com.ar")
    expect(source).not.toContain("https://claver.app")
    expect(source).toContain("await Promise.race")
  })
})
