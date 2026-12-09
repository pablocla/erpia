/**
 * G-06 — cableado: el footer de /p/trabajo usa EMP_{empresaId} y el signup lo procesa.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { parseRefEmpresa } from "@/lib/comercial/referido-empresa"

const read = (p: string) => readFileSync(path.resolve(process.cwd(), p), "utf8")

describe("G-06: ref del footer → signup", () => {
  it("el footer de /p/trabajo/[token] arma ?ref=EMP_{empresaId} en los dos enlaces", () => {
    const src = read("app/p/trabajo/[token]/page.tsx")
    const links = src.match(/ref=\$\{encodeURIComponent\(`EMP_\$\{trabajo\.empresaId\}`\)\}/g) ?? []
    expect(links.length).toBe(2)
    expect(src).toContain("/login/register?activar=oficios&ref=")
    // el valor que llega al signup es parseable
    expect(parseRefEmpresa(`EMP_${9}`)).toBe(9)
  })

  it("el signup registra el referido de empresa solo si el ref no fue un partner", () => {
    const src = read("app/api/auth/signup/route.ts")
    expect(src).toContain('await import("@/lib/comercial/referido-empresa")')
    expect(src).toContain("await registrarReferidoEmpresa(empresaId, ref)")
    const partnerIdx = src.indexOf("assignReferralToEmpresa(empresaId, ref)")
    const viralIdx = src.indexOf("registrarReferidoEmpresa(empresaId, ref)")
    expect(partnerIdx).toBeGreaterThan(-1)
    expect(viralIdx).toBeGreaterThan(partnerIdx)
  })
})
