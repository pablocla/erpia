import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest, NextResponse } from "next/server"

const mockGetAuthContext = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: mockGetAuthContext,
  whereEmpresa: (empresaId: number) => ({ empresaId }),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    numerador: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    cuentaContable: { findMany: vi.fn(), count: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock("@/lib/config/maestro-service", () => ({
  maestroService: { listar: vi.fn(), obtener: vi.fn(), crear: vi.fn(), actualizar: vi.fn(), desactivar: vi.fn() },
}))

vi.mock("@/lib/contabilidad/plantilla-asiento-service", () => ({
  plantillaAsientoService: { listar: vi.fn(), obtener: vi.fn(), crear: vi.fn(), actualizar: vi.fn(), eliminar: vi.fn(), generarDesdePlantilla: vi.fn() },
}))

vi.mock("@/lib/config/tabla-auxiliar-service", () => ({
  tablaAuxiliarService: { listarTablas: vi.fn(), obtenerTabla: vi.fn(), obtenerTablaPorCodigo: vi.fn(), crearTabla: vi.fn(), actualizarTabla: vi.fn(), eliminarTabla: vi.fn(), agregarValor: vi.fn() },
}))

import * as maestrosRoute from "@/app/api/config/maestros/route"
import * as numeradoresRoute from "@/app/api/config/numeradores/route"
import * as planCuentasRoute from "@/app/api/config/plan-cuentas/route"
import * as plantillasRoute from "@/app/api/config/plantillas-asiento/route"
import * as tablasRoute from "@/app/api/config/tablas-auxiliares/route"

describe("P0 app/api/config/* auth guards", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetAuthContext.mockReturnValue({
      ok: false,
      response: NextResponse.json({ error: "No autorizado" }, { status: 401 }),
    })
  })

  it("rechaza con 401 GET y POST sin token en las 5 rutas de config", async () => {
    const routes = [
      { name: "maestros", mod: maestrosRoute },
      { name: "numeradores", mod: numeradoresRoute },
      { name: "plan-cuentas", mod: planCuentasRoute },
      { name: "plantillas-asiento", mod: plantillasRoute },
      { name: "tablas-auxiliares", mod: tablasRoute },
    ]

    for (const r of routes) {
      const reqGet = new NextRequest(`http://localhost/api/config/${r.name}?empresaId=2`)
      const resGet = await r.mod.GET(reqGet)
      expect(resGet.status, `${r.name} GET`).toBe(401)

      const reqPost = new NextRequest(`http://localhost/api/config/${r.name}`, {
        method: "POST",
        body: JSON.stringify({ empresaId: 2 }),
      })
      const resPost = await r.mod.POST(reqPost)
      expect(resPost.status, `${r.name} POST`).toBe(401)
    }
  })

  it("maestros PUT bloquea modificación cross-tenant devolviendo 404", async () => {
    const { maestroService } = await import("@/lib/config/maestro-service")
    mockGetAuthContext.mockReturnValue({
      ok: true,
      auth: { userId: 1, empresaId: 10, rol: "admin", email: "a@a.com" },
    })
    vi.mocked(maestroService.obtener).mockResolvedValueOnce({ id: 99, empresaId: 777 } as never)

    const req = new NextRequest("http://localhost/api/config/maestros", {
      method: "PUT",
      body: JSON.stringify({ modelo: "sucursal", id: 99, nombre: "Hackeado" }),
    })
    const res = await maestrosRoute.PUT(req)
    expect(res.status).toBe(404)
    expect(maestroService.actualizar).not.toHaveBeenCalled()
  })
})
