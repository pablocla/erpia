import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mockPrisma = vi.hoisted(() => {
  const tx = {
    contratoAlquiler: {
      create: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
    propiedad: {
      updateMany: vi.fn(),
    },
  }
  return {
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    _tx: tx,
    empresa: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    contadorClienteLink: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
    factura: {
      count: vi.fn(),
      aggregate: vi.fn(),
    },
    propiedad: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    cliente: {
      findFirst: vi.fn(),
    },
    contratoAlquiler: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
  }
})

const mockGetAuthContext = vi.hoisted(() => vi.fn())
const mockPersistSistemaLog = vi.hoisted(() => vi.fn().mockResolvedValue(null))

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}))

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: mockGetAuthContext,
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({
    empresaId,
    ...extra,
  }),
}))

vi.mock("@/lib/comercial/trial-service", () => ({
  getTrialStatus: vi.fn().mockResolvedValue({ diasRestantes: 10, expirado: false }),
}))

vi.mock("@/lib/ops/sistema-log", () => ({
  persistSistemaLog: mockPersistSistemaLog,
}))

import {
  autorizarEstudioDesdeCliente,
  invitarClienteAEstudio,
  listClientesDelEstudio,
} from "@/lib/contador/multi-empresa-service"
import { GET as getResumenCliente } from "@/app/api/contador/clientes/[empresaId]/resumen/route"
import {
  actualizarEstadoPropiedad,
  crearContratoAlquiler,
  crearPropiedad,
} from "@/lib/inmobiliaria/inmobiliaria-service"
import {
  aplicarAjusteContratoAlquiler,
  calcularAjusteAlquiler,
} from "@/lib/inmobiliaria/alquileres-service"

describe("Batch 4: CLV-10 (Estudio Contable) + G-09 (Inmobiliaria)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetAuthContext.mockResolvedValue({
      ok: true,
      auth: { empresaId: 10, userId: 1, email: "estudio@claver.com.ar", rol: "dueno" },
    })
  })

  describe("CLV-10: Consentimiento explícito, cross-tenant 403 y semáforo", () => {
    it("invitarClienteAEstudio crea vínculo inactivo (activo: false) y /resumen devuelve 403 hasta que el cliente apruebe", async () => {
      mockPrisma.empresa.findUnique
        .mockResolvedValueOnce({ id: 10 })
        .mockResolvedValueOnce({ id: 20, nombre: "Comercio B" })
      mockPrisma.contadorClienteLink.findUnique.mockResolvedValueOnce(null)
      mockPrisma.contadorClienteLink.upsert.mockResolvedValueOnce({
        id: 1,
        estudioEmpresaId: 10,
        clienteEmpresaId: 20,
        activo: false,
        notas: "PENDIENTE_AUTORIZACION",
      })

      const inv = await invitarClienteAEstudio({ estudioEmpresaId: 10, clienteEmpresaId: 20 })
      expect(inv.activo).toBe(false)
      expect(mockPrisma.contadorClienteLink.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ activo: false }),
        }),
      )

      // Sin autorización activa -> 403 en API
      mockPrisma.contadorClienteLink.findFirst.mockResolvedValueOnce(null)
      const res403 = await getResumenCliente(
        new NextRequest("https://claver.com.ar/api/contador/clientes/20/resumen"),
        { params: Promise.resolve({ empresaId: "20" }) },
      )
      expect(res403.status).toBe(403)

      // El cliente 20 autoriza al estudio 10 -> activo: true
      mockPrisma.empresa.findUnique
        .mockResolvedValueOnce({ id: 10 })
        .mockResolvedValueOnce({ id: 20, nombre: "Comercio B" })
      mockPrisma.contadorClienteLink.upsert.mockResolvedValueOnce({
        id: 1,
        estudioEmpresaId: 10,
        clienteEmpresaId: 20,
        activo: true,
      })

      const authRes = await autorizarEstudioDesdeCliente({
        clienteEmpresaId: 20,
        estudioCuitOrId: "10",
      })
      expect(authRes.activo).toBe(true)
    })

    it("calcula semáforo operativo rojo/amarillo/verde según CAE pendientes y comprobantes", async () => {
      mockPrisma.contadorClienteLink.findMany.mockResolvedValueOnce([
        {
          id: 1,
          permisos: "lectura_fiscal",
          clienteEmpresaId: 20,
          clienteEmpresa: { id: 20, nombre: "Rojo SRL", cuit: "30-11111111-1", email: null, rubro: "kiosco" },
        },
        {
          id: 2,
          permisos: "lectura_fiscal",
          clienteEmpresaId: 21,
          clienteEmpresa: { id: 21, nombre: "Verde SA", cuit: "30-22222222-2", email: null, rubro: "ferreteria" },
        },
      ])

      // Cliente 20: 10 facturas, 2 CAE pendientes -> rojo
      // Cliente 21: 15 facturas, 0 CAE pendientes -> verde
      mockPrisma.factura.count
        .mockResolvedValueOnce(10)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(15)
        .mockResolvedValueOnce(0)
      mockPrisma.factura.aggregate
        .mockResolvedValueOnce({ _sum: { total: 500_000 } })
        .mockResolvedValueOnce({ _sum: { total: 1_250_000 } })

      const list = await listClientesDelEstudio(10)
      expect(list[0].indicadores.semaforo).toBe("rojo")
      expect(list[0].indicadores.caePendientes).toBe(2)
      expect(list[1].indicadores.semaforo).toBe("verde")
      expect(list[1].indicadores.ventasMesArs).toBe(1_250_000)
    })
  })

  describe("G-09: Multi-tenant Inmobiliaria + Ajuste ICL/IPC", () => {
    it("rechaza crearPropiedad o crearContratoAlquiler con inquilino/propietario de otra empresa", async () => {
      mockPrisma.cliente.findFirst.mockResolvedValueOnce(null)
      await expect(
        crearPropiedad(10, { titulo: "Depto", direccion: "Bv Oroño 100", propietarioId: 999 }),
      ).rejects.toThrow("Propietario no encontrado")

      mockPrisma.propiedad.findFirst.mockResolvedValueOnce({ id: 5, empresaId: 10, estado: "disponible" })
      mockPrisma.cliente.findFirst.mockResolvedValueOnce(null)

      await expect(
        crearContratoAlquiler(10, {
          propiedadId: 5,
          inquilinoId: 888,
          montoMensual: 350_000,
          fechaInicio: "2026-01-01",
          fechaFin: "2027-01-01",
        }),
      ).rejects.toThrow("Inquilino no encontrado")
    })

    it("valida estados permitidos en actualizarEstadoPropiedad y filtra updateMany por empresaId", async () => {
      await expect(
        actualizarEstadoPropiedad(10, 5, "ESTADO_FALSO" as unknown as "disponible"),
      ).rejects.toThrow("Estado de propiedad inválido")

      mockPrisma.propiedad.updateMany.mockResolvedValueOnce({ count: 1 })
      mockPrisma.propiedad.findFirst.mockResolvedValueOnce({ id: 5, empresaId: 10, estado: "reservada" })
      const row = await actualizarEstadoPropiedad(10, 5, "reservada")
      expect(row?.estado).toBe("reservada")
      expect(mockPrisma.propiedad.updateMany).toHaveBeenCalledWith({
        where: { empresaId: 10, id: 5 },
        data: { estado: "reservada" },
      })
    })

    it("calcula y aplica ajuste por ICL/IPC sobre contratos activos del tenant", async () => {
      const calc = calcularAjusteAlquiler(250_000, 18.5)
      expect(calc.montoNuevo).toBe(296_250)
      expect(calc.diferencia).toBe(46_250)
      expect(() => calcularAjusteAlquiler(250_000, 0)).toThrow()

      mockPrisma.contratoAlquiler.findFirst.mockResolvedValueOnce({
        id: 33,
        empresaId: 10,
        estado: "activo",
        montoMensual: 300_000,
        observaciones: "Contrato anual",
      })
      mockPrisma.contratoAlquiler.updateMany.mockResolvedValueOnce({ count: 1 })

      const res = await aplicarAjusteContratoAlquiler(10, 33, {
        indice: "ICL",
        porcentajeAjuste: 20,
      })

      expect(res).toEqual({
        contratoId: 33,
        indice: "ICL",
        montoAnterior: 300_000,
        porcentajeAjuste: 20,
        montoNuevo: 360_000,
        diferencia: 60_000,
      })
      expect(mockPrisma.contratoAlquiler.updateMany).toHaveBeenCalledWith({
        // bloqueo optimista: solo si sigue activo y con el monto leído
        where: { id: 33, empresaId: 10, estado: "activo", montoMensual: 300_000 },
        data: expect.objectContaining({ montoMensual: 360_000 }),
      })
      expect(mockPersistSistemaLog).toHaveBeenCalled()
    })
  })
})
