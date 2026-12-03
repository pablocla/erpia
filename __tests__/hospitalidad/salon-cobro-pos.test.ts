/**
 * Cobro de mesa por POS modo Mesa: el salón ya no expone "Facturar Comanda"
 * (AFIP + IVA encima + sin caja). lib/afip y /api/hospitalidad/facturar quedan intactos.
 */
import { describe, it, expect } from "vitest"
import { readFileSync, existsSync } from "fs"
import path from "path"

const root = path.resolve(__dirname, "../..")
const salon = readFileSync(path.join(root, "app/dashboard/hospitalidad/page.tsx"), "utf8")

describe("salón: cobro por POS", () => {
  it("no llama a /api/hospitalidad/facturar ni muestra 'Facturar Comanda'", () => {
    expect(salon).not.toContain("/api/hospitalidad/facturar")
    expect(salon).not.toContain("Facturar Comanda")
  })
  it("linkea al POS para cobrar la mesa y sin jerga de DB", () => {
    expect(salon).toContain('href="/dashboard/pos"')
    expect(salon).toContain("Cobrar en POS (modo Mesa)")
    expect(salon).not.toContain("desde la base de datos")
  })
  it("la ruta AFIP de facturar comanda sigue existiendo (no se tocó)", () => {
    expect(existsSync(path.join(root, "app/api/hospitalidad/facturar/route.ts"))).toBe(true)
  })
})
