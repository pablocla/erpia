import { describe, it, expect, vi, beforeEach } from "vitest"
import fs from "fs"
import path from "path"
import { navSections } from "@/lib/claver-cloud/nav-config"

const mockPrisma = vi.hoisted(() => ({
  conexionIntegracion: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  empresa: {
    findUnique: vi.fn(),
  },
  mercadoPagoConfig: {
    findUnique: vi.fn(),
  },
}))

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }))

import { listarConexionesEmpresa } from "@/lib/integrations/connection-service"

describe("listarConexionesEmpresa (anti-P2024)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPrisma.conexionIntegracion.findMany.mockResolvedValue([])
    mockPrisma.empresa.findUnique.mockResolvedValue({
      certificadoCRT: "CERT_PEM",
      cuit: "30-71234567-9",
    })
    mockPrisma.mercadoPagoConfig.findUnique.mockResolvedValue({
      accessToken: "enc:v1:abc",
      activo: true,
      nombreCuenta: "MP Principal",
    })
  })

  it("no dispara findUnique redundantes sobre conexionIntegracion y detecta fallbacks legacy", async () => {
    const res = await listarConexionesEmpresa(42)

    expect(mockPrisma.conexionIntegracion.findMany).toHaveBeenCalledTimes(1)
    expect(mockPrisma.conexionIntegracion.findUnique).not.toHaveBeenCalled()

    const afip = res.find((c) => c.integracionId === "afip")
    const mp = res.find((c) => c.integracionId === "mercado_pago")
    const shopify = res.find((c) => c.integracionId === "shopify")

    expect(afip?.estado).toBe("conectado")
    expect(afip?.cuentaExterna).toBe("CUIT 30-71234567-9")
    expect(mp?.estado).toBe("conectado")
    expect(mp?.cuentaExterna).toBe("MP Principal")
    expect(shopify?.estado).toBe("desconectado")
  })
})

describe("cloudNav i18n completeness", () => {
  const locales = ["es-AR", "es", "es-MX", "en", "en-US"]

  it("todos los items y secciones de navSections existen en los 5 archivos messages/*.json", () => {
    for (const locale of locales) {
      const filePath = path.join(process.cwd(), "messages", `${locale}.json`)
      const messages = JSON.parse(fs.readFileSync(filePath, "utf8"))
      const cloudNav = messages.cloudNav

      expect(cloudNav, `${locale}: falta cloudNav`).toBeDefined()
      for (const section of navSections) {
        expect(
          cloudNav.sections?.[section.label],
          `${locale}: falta cloudNav.sections.${section.label}`,
        ).toBeTruthy()
        for (const item of section.items) {
          expect(
            cloudNav.items?.[item.name],
            `${locale}: falta cloudNav.items.${item.name}`,
          ).toBeTruthy()
        }
      }
    }
  })
})
