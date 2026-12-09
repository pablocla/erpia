import { describe, it, expect, vi, beforeEach } from "vitest"
import { mockPrismaClient } from "../setup"

const soapMock = vi.hoisted(() => ({ createClientAsync: vi.fn() }))
vi.mock("soap", () => ({ default: soapMock }))

const authMock = vi.hoisted(() => ({ authenticate: vi.fn() }))
vi.mock("@/lib/afip/soap-client", () => ({
  AFIPSoapClient: class {
    authenticate = authMock.authenticate
  },
}))
vi.mock("@/lib/config/parametro-service", () => ({
  getParametro: vi.fn(async (_e: number, _k: string, def: number) => def),
}))
vi.mock("@/lib/afip/resolver-percepciones-factura", () => ({
  resolverPercepcionesFactura: vi.fn(async () => ({ totalPercepciones: 0, tributos: [] })),
}))
vi.mock("@/lib/automation/emit-event", () => ({ emitAutomationEvent: vi.fn() }))

import { CAEAService } from "@/lib/afip/caea-service"
import { informarComprobantesCaeaPendientes } from "@/lib/afip/caea-informar"
import { emitirConCaeaFactura } from "@/lib/afip/emitir-caea-factura"

const AUTH = { token: "t", sign: "s", expiration: new Date() } as never

function aprobado() {
  return [{ FECAEARegInformativoResult: { FeDetResp: { FECAEADetResponse: { Resultado: "A" } } } }]
}
function rechazado() {
  return [{ FECAEARegInformativoResult: { FeDetResp: { FECAEADetResponse: { Resultado: "R", Observaciones: { Obs: "dup" } } } } }]
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("CAEAService (SOAP mockeado)", () => {
  it("solicitarCAEA devuelve el CAEA otorgado", async () => {
    soapMock.createClientAsync.mockResolvedValue({
      FECAEASolicitarAsync: vi.fn().mockResolvedValue([
        { FECAEASolicitarResult: { ResultGet: { CAEA: "12345678901234", FchVigDesde: "20260801", FchVigHasta: "20260815", FchTopeInf: "20260825" } } },
      ]),
    })
    const r = await new CAEAService("homologacion").solicitarCAEA(AUTH, "20111111112", 1)
    expect(r.caea).toBe("12345678901234")
    expect([1, 2]).toContain(r.quincena)
  })

  it("solicitarCAEA sin CAEA otorgado lanza error (no inventa un CAEA)", async () => {
    soapMock.createClientAsync.mockResolvedValue({
      FECAEASolicitarAsync: vi.fn().mockResolvedValue([{ FECAEASolicitarResult: { Errors: { Err: { Code: 15008 } } } }]),
    })
    await expect(new CAEAService("homologacion").solicitarCAEA(AUTH, "20111111112", 1)).rejects.toThrow("CAEA no otorgado")
  })

  it("solicitarCAEA ante timeout de AFIP propaga el error (el caller decide reintentar)", async () => {
    soapMock.createClientAsync.mockRejectedValue(new Error("ETIMEDOUT"))
    await expect(new CAEAService("homologacion").solicitarCAEA(AUTH, "20111111112", 1)).rejects.toThrow("ETIMEDOUT")
  })

  it("informarComprobantesCAEA: un request por comprobante; timeout y rechazo quedan como error sin tirar", async () => {
    const informar = vi
      .fn()
      .mockResolvedValueOnce(aprobado())
      .mockRejectedValueOnce(new Error("ETIMEDOUT"))
      .mockResolvedValueOnce(rechazado())
    soapMock.createClientAsync.mockResolvedValue({ FECAEARegInformativoAsync: informar })
    const base = { tipoCbte: 6, fecha: "20260801", docTipo: 99, docNro: "0", impTotal: 121, impNeto: 100, impIVA: 21, impTrib: 0 }
    const r = await new CAEAService("homologacion").informarComprobantesCAEA(AUTH, "20111111112", 1, "12345678901234", [
      { ...base, cbteDesde: 10, cbteHasta: 10 },
      { ...base, cbteDesde: 11, cbteHasta: 11 },
      { ...base, cbteDesde: 12, cbteHasta: 12 },
    ])
    expect(informar).toHaveBeenCalledTimes(3)
    expect(r.ok).toBe(false)
    expect(r.errores).toHaveLength(2)
    expect(r.errores[0]).toContain("Cbte 11")
    expect(r.errores[1]).toContain("Cbte 12")
  })
})

// ───────────────────────── informar pendientes ─────────────────────────

interface FacRow {
  id: number
  empresaId: number
  puntoVenta: number
  tipoCbte: number
  numero: number
  estado: string
  caea: string
  modalidadAuth: string
}

function facRow(numero: number, over: Partial<FacRow> = {}): FacRow {
  return { id: numero, empresaId: 1, puntoVenta: 1, tipoCbte: 6, numero, estado: "caea_emitida", caea: "CAEA-VIG-0000001", modalidadAuth: "CAEA", ...over }
}

function setupInformar(rows: FacRow[], caeaVigente: string | null = "CAEA-VIG-0000001") {
  mockPrismaClient.empresa.findUnique.mockResolvedValue({
    cuit: "20111111112",
    certificadoCRT: "crt",
    certificadoKEY: "key",
    entornoAfip: "homologacion",
    caeaVigente,
  })
  mockPrismaClient.factura.findMany.mockImplementation(async ({ where }: any) =>
    rows
      .filter((r) => r.empresaId === where.empresaId && r.estado === where.estado && (typeof where.caea === "string" ? r.caea === where.caea : where.caea?.not === null ? r.caea != null : true) && r.modalidadAuth === where.modalidadAuth)
      .sort((a, b) => a.numero - b.numero)
      .map((r) => ({
        ...r,
        cliente: null,
        lineas: [{ porcentajeIva: 21, subtotal: 100, iva: 21 }],
        tributos: [],
        createdAt: new Date("2026-08-02T12:00:00Z"),
        total: 121,
        subtotal: 100,
        iva: 21,
        totalPercepciones: 0,
        netoNoGravado: 0,
        netoExento: 0,
        monedaOrigen: "PES",
        tipoCambio: 1,
        concepto: 1,
        condicionIvaReceptor: null,
      })),
  )
  mockPrismaClient.factura.updateMany.mockImplementation(async ({ where, data }: any) => {
    let count = 0
    for (const r of rows) {
      const okId = where.id?.in ? where.id.in.includes(r.id) : r.id === where.id
      if (okId && (!where.estado || r.estado === where.estado)) {
        Object.assign(r, data)
        count++
      }
    }
    return { count }
  })
  authMock.authenticate.mockResolvedValue(AUTH)
}

describe("informarComprobantesCaeaPendientes (idempotencia / reintentos)", () => {
  it("informa todo una vez y la segunda pasada no vuelve a llamar a AFIP", async () => {
    const rows = [facRow(101), facRow(102), facRow(103)]
    setupInformar(rows)
    const informar = vi.fn().mockResolvedValue(aprobado())
    soapMock.createClientAsync.mockResolvedValue({ FECAEARegInformativoAsync: informar })

    const r1 = await informarComprobantesCaeaPendientes(1)
    expect(r1).toMatchObject({ informados: 3, ok: true })
    expect(rows.every((r) => r.estado === "caea_informada")).toBe(true)

    const r2 = await informarComprobantesCaeaPendientes(1)
    expect(r2).toMatchObject({ informados: 0, ok: true })
    expect(informar).toHaveBeenCalledTimes(3) // ni una llamada extra
  })

  it("timeout en un comprobante: los demás se marcan, ese queda pendiente y se reintenta solo ese; ningún número se informa dos veces", async () => {
    const rows = [facRow(101), facRow(102), facRow(103)]
    setupInformar(rows)
    const enviados: number[] = []
    let fallar102 = true
    const informar = vi.fn(async (req: any) => {
      const n = req.FeCAEARegInfReq.FeDetReq.FECAEADetRequest.CbteDesde as number
      if (n === 102 && fallar102) throw new Error("ETIMEDOUT")
      enviados.push(n)
      return aprobado()
    })
    soapMock.createClientAsync.mockResolvedValue({ FECAEARegInformativoAsync: informar })

    const r1 = await informarComprobantesCaeaPendientes(1)
    expect(r1.ok).toBe(false)
    expect(r1.informados).toBe(2)
    expect(rows.map((r) => r.estado)).toEqual(["caea_informada", "caea_emitida", "caea_informada"])

    fallar102 = false
    const r2 = await informarComprobantesCaeaPendientes(1)
    expect(r2).toMatchObject({ informados: 1, ok: true })
    expect(enviados.sort()).toEqual([101, 102, 103]) // cada número exactamente una vez, sin saltos
  })

  it("marca cada factura apenas AFIP la acepta (antes de pedir la siguiente): una caída a mitad de pasada no re-informa lo ya aceptado", async () => {
    const rows = [facRow(101), facRow(102)]
    setupInformar(rows)
    const orden: string[] = []
    const baseUpdate = mockPrismaClient.factura.updateMany.getMockImplementation()!
    mockPrismaClient.factura.updateMany.mockImplementation(async (args: any) => {
      orden.push(`mark:${args.where.id?.in ? args.where.id.in.join(",") : args.where.id}`)
      return baseUpdate(args)
    })
    soapMock.createClientAsync.mockResolvedValue({
      FECAEARegInformativoAsync: vi.fn(async (req: any) => {
        orden.push(`informar:${req.FeCAEARegInfReq.FeDetReq.FECAEADetRequest.CbteDesde}`)
        return aprobado()
      }),
    })
    await informarComprobantesCaeaPendientes(1)
    expect(orden.indexOf("mark:101")).toBeGreaterThan(-1)
    expect(orden.indexOf("mark:101")).toBeLessThan(orden.indexOf("informar:102"))
  })

  it("rechazo de AFIP (Resultado R) no marca la factura y devuelve el error", async () => {
    const rows = [facRow(101)]
    setupInformar(rows)
    soapMock.createClientAsync.mockResolvedValue({ FECAEARegInformativoAsync: vi.fn().mockResolvedValue(rechazado()) })
    const r = await informarComprobantesCaeaPendientes(1)
    expect(r.ok).toBe(false)
    expect(r.informados).toBe(0)
    expect(rows[0].estado).toBe("caea_emitida")
  })

  it("si falla la autenticación (timeout WSAA) propaga y no marca nada", async () => {
    const rows = [facRow(101)]
    setupInformar(rows)
    authMock.authenticate.mockRejectedValue(new Error("ETIMEDOUT"))
    await expect(informarComprobantesCaeaPendientes(1)).rejects.toThrow("ETIMEDOUT")
    expect(rows[0].estado).toBe("caea_emitida")
  })

  it("sin certificados no llama a AFIP; sin CAEA vigente igual informa las pendientes (con su propio CAEA)", async () => {
    const rows = [facRow(101)]
    setupInformar(rows, null)
    const informar = vi.fn().mockResolvedValue(aprobado())
    soapMock.createClientAsync.mockResolvedValue({ FECAEARegInformativoAsync: informar })
    expect(await informarComprobantesCaeaPendientes(1)).toMatchObject({ informados: 1, ok: true })
    expect(rows[0].estado).toBe("caea_informada")
    soapMock.createClientAsync.mockClear()
    mockPrismaClient.empresa.findUnique.mockResolvedValue({ cuit: "1", certificadoCRT: null, certificadoKEY: null })
    expect((await informarComprobantesCaeaPendientes(1)).ok).toBe(false)
    expect(soapMock.createClientAsync).not.toHaveBeenCalled()
  })

  // HALLAZGO (no corregido: toca lib/afip y no es trivial). Cuando se solicita el CAEA de la quincena siguiente,
  // Empresa.caeaVigente se pisa y las facturas emitidas con el CAEA anterior quedan sin informar para siempre.
  // it.fails: pasa mientras el bug exista; cuando se corrija, vitest lo marcará para sacar el `.fails`.
  it("facturas emitidas con el CAEA de la quincena anterior también se informan (fix G-11/AFIP)", async () => {
    const rows = [facRow(101, { caea: "CAEA-ANTERIOR-001" })]
    setupInformar(rows, "CAEA-NUEVO-0000002")
    soapMock.createClientAsync.mockResolvedValue({ FECAEARegInformativoAsync: vi.fn().mockResolvedValue(aprobado()) })
    const r = await informarComprobantesCaeaPendientes(1)
    expect(r.informados).toBe(1)
  })
})

// ───────────────────────── emisión offline con CAEA ─────────────────────────

function facturaBase(over: Record<string, unknown> = {}) {
  return {
    id: 7,
    empresaId: 1,
    estado: "pendiente_cae",
    modalidadAuth: null,
    caea: null,
    cae: null,
    numero: 55,
    tipoCbte: 6,
    puntoVenta: 1,
    subtotal: 100,
    total: 121,
    totalPercepciones: 0,
    monedaOrigen: "PES",
    tipoCambio: 1,
    condicionIvaReceptor: null,
    qrBase64: null,
    vencimientoCAE: null,
    lineas: [{ descripcion: "x", cantidad: 1, precioUnitario: 100, subtotal: 100, porcentajeIva: 21 }],
    tributos: [],
    empresa: { id: 1, cuit: "20111111112" },
    cliente: null,
    ...over,
  }
}

function empresaConCaea(vigHasta: Date | null) {
  mockPrismaClient.empresa.findUnique.mockResolvedValue({
    caeaVigente: "12345678901234",
    caeaVigDesde: new Date("2026-01-01"),
    caeaVigHasta: vigHasta,
    caeaTopeInformar: null,
  })
}

describe("emitirConCaeaFactura", () => {
  const futuro = new Date(Date.now() + 5 * 86400000)

  it("emite con el CAEA vigente, conserva el número de comprobante y la deja caea_emitida", async () => {
    mockPrismaClient.factura.findUnique.mockResolvedValue(facturaBase())
    empresaConCaea(futuro)
    const r = await emitirConCaeaFactura(7, "fallback")
    expect(r).toMatchObject({ ok: true, cae: "12345678901234" })
    expect(mockPrismaClient.factura.update).toHaveBeenCalledTimes(1)
    const data = mockPrismaClient.factura.update.mock.calls[0][0].data
    expect(data).toMatchObject({ modalidadAuth: "CAEA", caea: "12345678901234", estado: "caea_emitida" })
    expect(data.numero).toBeUndefined() // no renumera → no hay saltos ni duplicados
  })

  it("idempotente: factura ya emitida con CAEA no se vuelve a escribir", async () => {
    mockPrismaClient.factura.findUnique.mockResolvedValue(facturaBase({ modalidadAuth: "CAEA", caea: "12345678901234", estado: "caea_emitida" }))
    const r = await emitirConCaeaFactura(7, "fallback")
    expect(r.ok).toBe(true)
    expect(mockPrismaClient.factura.update).not.toHaveBeenCalled()
  })

  it("no pisa una factura que ya tiene CAE (evita autorizar dos veces el mismo número)", async () => {
    mockPrismaClient.factura.findUnique.mockResolvedValue(facturaBase({ estado: "emitida", cae: "70123456789012" }))
    empresaConCaea(futuro)
    const r = await emitirConCaeaFactura(7, "fallback")
    expect(r).toMatchObject({ ok: true, cae: "70123456789012" })
    expect(mockPrismaClient.factura.update).not.toHaveBeenCalled()
  })

  it("CAEA vencido o inexistente: error y no escribe", async () => {
    mockPrismaClient.factura.findUnique.mockResolvedValue(facturaBase())
    empresaConCaea(new Date(Date.now() - 86400000))
    const r = await emitirConCaeaFactura(7, "fallback")
    expect(r.ok).toBe(false)
    expect(mockPrismaClient.factura.update).not.toHaveBeenCalled()
  })

  it("tickets y facturas inexistentes se rechazan", async () => {
    mockPrismaClient.factura.findUnique.mockResolvedValueOnce(null)
    expect((await emitirConCaeaFactura(1)).ok).toBe(false)
    mockPrismaClient.factura.findUnique.mockResolvedValueOnce(facturaBase({ estado: "ticket" }))
    expect((await emitirConCaeaFactura(7)).ok).toBe(false)
    expect(mockPrismaClient.factura.update).not.toHaveBeenCalled()
  })

  it("dos emisiones consecutivas del mismo comprobante dejan un único CAEA (segunda sale por el atajo idempotente)", async () => {
    const fila: any = facturaBase()
    mockPrismaClient.factura.findUnique.mockImplementation(async () => ({ ...fila }))
    mockPrismaClient.factura.update.mockImplementation(async ({ data }: any) => Object.assign(fila, data))
    empresaConCaea(futuro)
    await emitirConCaeaFactura(7, "fallback")
    await emitirConCaeaFactura(7, "fallback")
    expect(mockPrismaClient.factura.update).toHaveBeenCalledTimes(1)
  })
})