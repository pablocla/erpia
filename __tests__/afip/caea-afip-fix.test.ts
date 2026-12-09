import { describe, it, expect, vi, beforeEach } from "vitest"
import { mockPrismaClient } from "../setup"

const soapMock = vi.hoisted(() => ({ createClientAsync: vi.fn() }))
vi.mock("soap", () => ({ default: soapMock }))

const authMock = vi.hoisted(() => ({ authenticate: vi.fn() }))
vi.mock("@/lib/afip/soap-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/afip/soap-client")>("@/lib/afip/soap-client")
  return {
    ...actual,
    AFIPSoapClient: class extends actual.AFIPSoapClient {
      authenticate = authMock.authenticate
    },
  }
})
vi.mock("@/lib/config/parametro-service", () => ({
  getParametro: vi.fn(async (_e: number, _k: string, def: number) => def),
}))
vi.mock("@/lib/afip/resolver-percepciones-factura", () => ({
  resolverPercepcionesFactura: vi.fn(async () => ({ totalPercepciones: 0, tributos: [] })),
}))
vi.mock("@/lib/automation/emit-event", () => ({ emitAutomationEvent: vi.fn() }))
vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(async () => ({ ok: true, auth: { empresaId: 1 } })),
}))

import { informarComprobantesCaeaPendientes, ESTADO_INFORMANDO, CLAIM_TTL_MS } from "@/lib/afip/caea-informar"
import { esComprobanteYaInformado } from "@/lib/afip/caea-service"
import { isAfipNetworkError } from "@/lib/afip/caea-config"
import { solicitarCaeFactura } from "@/lib/afip/solicitar-cae-factura"
import { POST as postCaea } from "@/app/api/afip/caea/route"

const AUTH = { token: "t", sign: "s", expiration: new Date() } as never

const aprobado = () => [{ FECAEARegInformativoResult: { FeDetResp: { FECAEADetResponse: { Resultado: "A" } } } }]
const yaInformado = () => [
  {
    FECAEARegInformativoResult: {
      FeDetResp: { FECAEADetResponse: { Resultado: "R", Observaciones: { Obs: { Code: 15002, Msg: "El comprobante ya fue informado" } } } },
    },
  },
]
const rechazado = () => [
  { FECAEARegInformativoResult: { FeDetResp: { FECAEADetResponse: { Resultado: "R", Observaciones: { Obs: { Code: 1, Msg: "Importe inválido" } } } } } },
]

interface Row {
  id: number
  empresaId: number
  puntoVenta: number
  tipoCbte: number
  numero: number
  estado: string
  caea: string | null
  modalidadAuth: string
  updatedAt: Date
}
const row = (numero: number, over: Partial<Row> = {}): Row => ({
  id: numero,
  empresaId: 1,
  puntoVenta: 1,
  tipoCbte: 6,
  numero,
  estado: "caea_emitida",
  caea: "CAEA-ACTUAL-000001",
  modalidadAuth: "CAEA",
  updatedAt: new Date(),
  ...over,
})

function matchEstado(where: any, r: Row) {
  if (where.estado == null) return true
  if (typeof where.estado === "string") return r.estado === where.estado
  return true
}

function setupInformar(rows: Row[], caeaVigente: string | null = "CAEA-ACTUAL-000001") {
  mockPrismaClient.empresa.findUnique.mockResolvedValue({
    cuit: "20111111112",
    certificadoCRT: "crt",
    certificadoKEY: "key",
    entornoAfip: "homologacion",
    caeaVigente,
  })
  mockPrismaClient.factura.findMany.mockImplementation(async ({ where }: any) =>
    rows
      .filter(
        (r) =>
          r.empresaId === where.empresaId &&
          matchEstado(where, r) &&
          (where.caea?.not === null ? r.caea != null : true) &&
          r.modalidadAuth === where.modalidadAuth &&
          (where.puntoVenta ? r.puntoVenta === where.puntoVenta : true),
      )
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
      const okId = where.id?.in ? where.id.in.includes(r.id) : where.id == null || r.id === where.id
      const okEmp = where.empresaId == null || r.empresaId === where.empresaId
      const okFecha = !where.updatedAt?.lt || r.updatedAt < where.updatedAt.lt
      if (okId && okEmp && okFecha && matchEstado(where, r)) {
        Object.assign(r, data, { updatedAt: new Date() })
        count++
      }
    }
    return { count }
  })
  authMock.authenticate.mockResolvedValue(AUTH)
}

beforeEach(() => {
  vi.clearAllMocks()
  soapMock.createClientAsync.mockReset()
})

describe("1) informar pendientes de quincenas anteriores con SU propio CAEA", () => {
  it("cada factura se informa con el CAEA guardado en ella, no con Empresa.caeaVigente", async () => {
    const rows = [
      row(101, { caea: "CAEA-ANTERIOR-0001" }),
      row(102, { caea: "CAEA-ANTERIOR-0002", puntoVenta: 2 }),
      row(103, { caea: "CAEA-ACTUAL-000001" }),
    ]
    setupInformar(rows, "CAEA-ACTUAL-000001")
    const enviados: Array<{ nro: number; caea: string; pv: number }> = []
    soapMock.createClientAsync.mockResolvedValue({
      FECAEARegInformativoAsync: vi.fn(async (req: any) => {
        enviados.push({
          nro: req.FeCAEARegInfReq.FeDetReq.FECAEADetRequest.CbteDesde,
          caea: req.FeCAEARegInfReq.FeDetReq.FECAEADetRequest.CAEA,
          pv: req.FeCAEARegInfReq.FeCabReq.PtoVta,
        })
        return aprobado()
      }),
    })
    const r = await informarComprobantesCaeaPendientes(1)
    expect(r).toMatchObject({ informados: 3, ok: true })
    expect(enviados.find((e) => e.nro === 101)?.caea).toBe("CAEA-ANTERIOR-0001")
    expect(enviados.find((e) => e.nro === 102)).toMatchObject({ caea: "CAEA-ANTERIOR-0002", pv: 2 })
    expect(enviados.find((e) => e.nro === 103)?.caea).toBe("CAEA-ACTUAL-000001")
    expect(rows.every((x) => x.estado === "caea_informada")).toBe(true)
  })

  it("facturas sin CAEA (null) no se mandan", async () => {
    const rows = [row(101, { caea: null })]
    setupInformar(rows)
    soapMock.createClientAsync.mockResolvedValue({ FECAEARegInformativoAsync: vi.fn() })
    expect(await informarComprobantesCaeaPendientes(1)).toMatchObject({ informados: 0 })
  })
})

describe("3) claim condicional entre cron y PUT", () => {
  it("dos pasadas simultáneas informan cada comprobante una sola vez", async () => {
    const rows = [row(101), row(102)]
    setupInformar(rows)
    const enviados: number[] = []
    soapMock.createClientAsync.mockResolvedValue({
      FECAEARegInformativoAsync: vi.fn(async (req: any) => {
        enviados.push(req.FeCAEARegInfReq.FeDetReq.FECAEADetRequest.CbteDesde)
        await new Promise((r) => setTimeout(r, 5))
        return aprobado()
      }),
    })
    const [a, b] = await Promise.all([informarComprobantesCaeaPendientes(1), informarComprobantesCaeaPendientes(1)])
    expect(enviados.sort()).toEqual([101, 102])
    expect(a.informados + b.informados).toBe(2)
    expect(rows.every((x) => x.estado === "caea_informada")).toBe(true)
  })

  it("un claim reciente de otro proceso no se toca; uno vencido (TTL) se libera y se informa", async () => {
    const reciente = row(101, { estado: ESTADO_INFORMANDO, updatedAt: new Date() })
    const vencido = row(102, { estado: ESTADO_INFORMANDO, updatedAt: new Date(Date.now() - CLAIM_TTL_MS - 60_000) })
    const rows = [reciente, vencido]
    setupInformar(rows)
    const enviados: number[] = []
    soapMock.createClientAsync.mockResolvedValue({
      FECAEARegInformativoAsync: vi.fn(async (req: any) => {
        enviados.push(req.FeCAEARegInfReq.FeDetReq.FECAEADetRequest.CbteDesde)
        return aprobado()
      }),
    })
    await informarComprobantesCaeaPendientes(1)
    expect(enviados).toEqual([102])
    expect(reciente.estado).toBe(ESTADO_INFORMANDO)
    expect(vencido.estado).toBe("caea_informada")
  })

  it("si AFIP rechaza o hay timeout, se libera el claim (vuelve a caea_emitida) para reintentar", async () => {
    const rows = [row(101), row(102)]
    setupInformar(rows)
    soapMock.createClientAsync.mockResolvedValue({
      FECAEARegInformativoAsync: vi.fn(async (req: any) => {
        if (req.FeCAEARegInfReq.FeDetReq.FECAEADetRequest.CbteDesde === 101) throw new Error("ETIMEDOUT")
        return rechazado()
      }),
    })
    const r = await informarComprobantesCaeaPendientes(1)
    expect(r.ok).toBe(false)
    expect(rows.map((x) => x.estado)).toEqual(["caea_emitida", "caea_emitida"])
  })
})

describe("4) respuesta 'ya informado' de AFIP cuenta como éxito", () => {
  it("detecta variantes de texto y no confunde otros rechazos", () => {
    expect(esComprobanteYaInformado({ Obs: { Msg: "El comprobante ya fue informado" } })).toBe(true)
    expect(esComprobanteYaInformado("Comprobante ya informado para el CAEA")).toBe(true)
    expect(esComprobanteYaInformado("El comprobante ya se encuentra registrado")).toBe(true)
    expect(esComprobanteYaInformado({ Obs: { Msg: "Importe inválido" } })).toBe(false)
    expect(esComprobanteYaInformado(undefined)).toBe(false)
  })

  it("marca la factura como caea_informada y no la reporta como error", async () => {
    const rows = [row(101), row(102)]
    setupInformar(rows)
    soapMock.createClientAsync.mockResolvedValue({
      FECAEARegInformativoAsync: vi.fn(async (req: any) =>
        req.FeCAEARegInfReq.FeDetReq.FECAEADetRequest.CbteDesde === 101 ? yaInformado() : aprobado(),
      ),
    })
    const r = await informarComprobantesCaeaPendientes(1)
    expect(r).toMatchObject({ informados: 2, ok: true, errores: [] })
    expect(rows.every((x) => x.estado === "caea_informada")).toBe(true)
  })

  it("un rechazo real sigue siendo error y libera el claim", async () => {
    const rows = [row(101)]
    setupInformar(rows)
    soapMock.createClientAsync.mockResolvedValue({ FECAEARegInformativoAsync: vi.fn().mockResolvedValue(rechazado()) })
    const r = await informarComprobantesCaeaPendientes(1)
    expect(r.ok).toBe(false)
    expect(rows[0].estado).toBe("caea_emitida")
  })
})

describe("6) isAfipNetworkError", () => {
  it("reconoce ECONNRESET, EAI_AGAIN, ESOCKETTIMEDOUT y fetch failed además de los anteriores", () => {
    for (const m of ["read ECONNRESET", "getaddrinfo EAI_AGAIN wsfe", "ESOCKETTIMEDOUT", "TypeError: fetch failed", "ETIMEDOUT", "ECONNREFUSED"]) {
      expect(isAfipNetworkError(new Error(m)), m).toBe(true)
    }
    expect(isAfipNetworkError(new Error("AFIP rechazó: importe"))).toBe(false)
  })
})

// ───────────────────────── 2) timeout al pedir CAE ─────────────────────────

function facturaCae(over: Record<string, unknown> = {}) {
  return {
    id: 7,
    empresaId: 1,
    estado: "pendiente",
    modalidadAuth: "CAE",
    caea: null,
    cae: null,
    numero: 55,
    tipoCbte: 6,
    puntoVenta: 1,
    concepto: 1,
    subtotal: 100,
    iva: 21,
    total: 121,
    totalPercepciones: 0,
    netoNoGravado: 0,
    netoExento: 0,
    monedaOrigen: "PES",
    tipoCambio: 1,
    condicionIvaReceptor: null,
    qrBase64: null,
    vencimientoCAE: null,
    createdAt: new Date(),
    lineas: [{ descripcion: "x", cantidad: 1, precioUnitario: 121, subtotal: 100, iva: 21, porcentajeIva: 21 }],
    tributos: [],
    empresa: { id: 1, cuit: "20111111112", certificadoCRT: "crt", certificadoKEY: "key", entorno: "homologacion" },
    cliente: null,
    ...over,
  }
}

/** SOAP con FECAESolicitar que da timeout y consultas configurables. */
function soapEscenario(opts: { ultimo?: number | Error; consulta?: unknown | Error }) {
  const emitir = vi.fn().mockRejectedValue(new Error("ETIMEDOUT"))
  const ultimo = vi.fn(async () => {
    if (opts.ultimo instanceof Error) throw opts.ultimo
    return [{ FECompUltimoAutorizadoResult: { CbteNro: opts.ultimo ?? 0 } }]
  })
  const consulta = vi.fn(async () => {
    if (opts.consulta instanceof Error) throw opts.consulta
    return [opts.consulta ?? {}]
  })
  soapMock.createClientAsync.mockResolvedValue({
    FECAESolicitarAsync: emitir,
    FECompUltimoAutorizadoAsync: ultimo,
    FECompConsultarAsync: consulta,
  })
  return { emitir, ultimo, consulta }
}

describe("2) timeout al pedir CAE: verificar en AFIP antes de caer a CAEA", () => {
  beforeEach(() => {
    authMock.authenticate.mockResolvedValue(AUTH)
    mockPrismaClient.factura.findUnique.mockResolvedValue(facturaCae())
    mockPrismaClient.factura.update.mockResolvedValue({})
    // CAEA vigente y habilitado → si se cayera a CAEA, la factura quedaría caea_emitida
    mockPrismaClient.empresa.findUnique.mockResolvedValue({
      caeaVigente: "12345678901234",
      caeaVigDesde: new Date(Date.now() - 86400000),
      caeaVigHasta: new Date(Date.now() + 5 * 86400000),
      caeaTopeInformar: null,
    })
  })

  const caeaWrites = () =>
    mockPrismaClient.factura.update.mock.calls.filter((c: any) => c[0].data?.modalidadAuth === "CAEA" || c[0].data?.estado === "caea_emitida")

  it("AFIP ya autorizó ese número: recupera el CAE con FECompConsultar y NO emite con CAEA", async () => {
    const s = soapEscenario({
      ultimo: 55,
      consulta: { FECompConsultarResult: { ResultGet: { CodAutorizacion: "70123456789012", FchVto: "20261219", EmisionTipo: "CAE" } } },
    })
    const r = await solicitarCaeFactura(7)
    expect(r).toMatchObject({ ok: true, cae: "70123456789012" })
    expect(s.ultimo).toHaveBeenCalledTimes(1)
    expect(s.consulta).toHaveBeenCalledTimes(1)
    const upd = mockPrismaClient.factura.update.mock.calls.at(-1)![0].data
    expect(upd).toMatchObject({ cae: "70123456789012", estado: "emitida" })
    expect(caeaWrites()).toHaveLength(0)
  })

  it("AFIP no autorizó (último < número): recién ahí cae al fallback CAEA", async () => {
    const s = soapEscenario({ ultimo: 54 })
    const r = await solicitarCaeFactura(7)
    expect(s.ultimo).toHaveBeenCalledTimes(1)
    expect(s.consulta).not.toHaveBeenCalled()
    expect(r).toMatchObject({ ok: true, cae: "12345678901234" })
    expect(caeaWrites().length).toBeGreaterThan(0)
  })

  it("si FECompUltimoAutorizado falla: indeterminado → pendiente_cae, sin CAEA", async () => {
    soapEscenario({ ultimo: new Error("ETIMEDOUT") })
    const r = await solicitarCaeFactura(7)
    expect(r.ok).toBe(false)
    expect(r.error).toContain("no se pudo confirmar")
    expect(caeaWrites()).toHaveLength(0)
    expect(mockPrismaClient.factura.update.mock.calls.at(-1)![0].data).toEqual({ estado: "pendiente_cae" })
  })

  it("último >= número pero FECompConsultar no devuelve código o falla: indeterminado, sin CAEA", async () => {
    soapEscenario({ ultimo: 60, consulta: { FECompConsultarResult: { Errors: { Err: "x" } } } })
    expect((await solicitarCaeFactura(7)).ok).toBe(false)
    soapEscenario({ ultimo: 60, consulta: new Error("ECONNRESET") })
    const r = await solicitarCaeFactura(7)
    expect(r.ok).toBe(false)
    expect(caeaWrites()).toHaveLength(0)
  })

  it("si falla la re-autenticación para consultar: indeterminado, sin CAEA", async () => {
    soapEscenario({ ultimo: 10 })
    authMock.authenticate.mockRejectedValue(new Error("ETIMEDOUT"))
    const r = await solicitarCaeFactura(7)
    expect(r.ok).toBe(false)
    expect(caeaWrites()).toHaveLength(0)
  })

  it("si lo autorizado en AFIP fue con CAEA (EmisionTipo CAEA) se guarda como CAEA, no como CAE", async () => {
    soapEscenario({
      ultimo: 55,
      consulta: { FECompConsultarResult: { ResultGet: { CodAutorizacion: "12345678901234", FchVto: "20261219", EmisionTipo: "CAEA" } } },
    })
    const r = await solicitarCaeFactura(7)
    expect(r.ok).toBe(true)
    expect(mockPrismaClient.factura.update.mock.calls.at(-1)![0].data).toMatchObject({ caea: "12345678901234", modalidadAuth: "CAEA" })
  })
})

// ───────────────────────── 5) POST /api/afip/caea ─────────────────────────

describe("5) POST /api/afip/caea no pisa un CAEA ya otorgado para la quincena", () => {
  const now = new Date()
  const periodo = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`
  const quincena = now.getDate() <= 15 ? 1 : 2
  const req = () => new Request("http://localhost/api/afip/caea", { method: "POST", body: JSON.stringify({ puntoVenta: 1 }) }) as never

  const empresa = (over: Record<string, unknown>) => ({
    cuit: "20111111112",
    certificadoCRT: "crt",
    certificadoKEY: "key",
    entornoAfip: "homologacion",
    caeaVigente: null,
    caeaPeriodo: null,
    caeaQuincena: null,
    caeaVigDesde: null,
    caeaVigHasta: null,
    caeaTopeInformar: null,
    ...over,
  })

  it("ya otorgado para la quincena en curso: devuelve el existente sin llamar a AFIP ni escribir", async () => {
    mockPrismaClient.empresa.findUnique.mockResolvedValue(
      empresa({
        caeaVigente: "11112222333344",
        caeaPeriodo: periodo,
        caeaQuincena: quincena,
        caeaVigDesde: new Date(now.getTime() - 86400000),
        caeaVigHasta: new Date(now.getTime() + 5 * 86400000),
      }),
    )
    const solicitar = vi.fn()
    soapMock.createClientAsync.mockResolvedValue({ FECAEASolicitarAsync: solicitar })
    const res = await postCaea(req())
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ ok: true, yaOtorgado: true, caea: "11112222333344" })
    expect(solicitar).not.toHaveBeenCalled()
    expect(authMock.authenticate).not.toHaveBeenCalled()
    expect(mockPrismaClient.empresa.update).not.toHaveBeenCalled()
  })

  it("CAEA guardado de otra quincena: pide uno nuevo y lo guarda", async () => {
    mockPrismaClient.empresa.findUnique.mockResolvedValue(
      empresa({ caeaVigente: "99998888777766", caeaPeriodo: "202001", caeaQuincena: 1, caeaVigHasta: new Date("2020-01-15") }),
    )
    authMock.authenticate.mockResolvedValue(AUTH)
    const solicitar = vi.fn().mockResolvedValue([
      { FECAEASolicitarResult: { ResultGet: { CAEA: "55556666777788", FchVigDesde: "20261201", FchVigHasta: "20261215", FchTopeInf: "20261225" } } },
    ])
    soapMock.createClientAsync.mockResolvedValue({ FECAEASolicitarAsync: solicitar })
    mockPrismaClient.empresa.update.mockResolvedValue({})
    const body = await (await postCaea(req())).json()
    expect(body).toMatchObject({ ok: true, caea: "55556666777788" })
    expect(body.yaOtorgado).toBeUndefined()
    expect(solicitar).toHaveBeenCalledTimes(1)
    expect(mockPrismaClient.empresa.update).toHaveBeenCalledTimes(1)
  })

  it("CAEA de la quincena en curso pero ya vencido por fecha: pide uno nuevo", async () => {
    mockPrismaClient.empresa.findUnique.mockResolvedValue(
      empresa({ caeaVigente: "11112222333344", caeaPeriodo: periodo, caeaQuincena: quincena, caeaVigHasta: new Date(now.getTime() - 86400000) }),
    )
    authMock.authenticate.mockResolvedValue(AUTH)
    soapMock.createClientAsync.mockResolvedValue({
      FECAEASolicitarAsync: vi.fn().mockResolvedValue([
        { FECAEASolicitarResult: { ResultGet: { CAEA: "55556666777788", FchVigDesde: "20261216", FchVigHasta: "20261231", FchTopeInf: "20270110" } } },
      ]),
    })
    const body = await (await postCaea(req())).json()
    expect(body.caea).toBe("55556666777788")
  })
})