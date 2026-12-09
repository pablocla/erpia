/**
 * G-09 — Aislamiento multi-tenant de Inmobiliaria (app/api/inmobiliaria/** + lib/inmobiliaria/**).
 * Prisma en memoria; rutas reales. Empresa A (10) intenta operar sobre recursos de la empresa B (20).
 * Un recurso ajeno debe responder 404 y quedar intacto.
 */
import { describe, it, expect, beforeEach, vi } from "vitest"
import { NextRequest } from "next/server"

const A = 10
const B = 20

const db = vi.hoisted(() => ({
  propiedades: [] as any[],
  contratos: [] as any[],
  clientes: [] as any[],
  facturas: [] as any[],
  cuentas: [] as any[],
  logs: [] as any[],
  seq: 1000,
}))
const mockAuth = vi.hoisted(() => vi.fn())
const mockAcceso = vi.hoisted(() => vi.fn())
const mockRegistrarCobro = vi.hoisted(() => vi.fn())
const mockLink = vi.hoisted(() => vi.fn())
const mockWA = vi.hoisted(() => vi.fn())
const mockConexiones = vi.hoisted(() => vi.fn())

function matches(row: any, where: Record<string, any> = {}, table = ""): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (k === "OR") return (v as any[]).some((w) => matches(row, w, table))
    if (k === "cliente" && table === "cuentaCobrar") {
      return matches(db.clientes.find((c) => c.id === row.clienteId) ?? {}, v, "cliente")
    }
    if (v !== null && typeof v === "object" && !(v instanceof Date)) {
      return Object.entries(v).every(([op, x]: [string, any]) => {
        const cur = row[k]
        switch (op) {
          case "not": return cur !== x
          case "in": return x.includes(cur)
          case "gt": return cur > x
          case "gte": return cur >= x
          case "lt": return cur < x
          case "lte": return cur <= x
          case "contains": return String(cur ?? "").includes(x)
          default: throw new Error(`operador no soportado en el fake: ${op}`)
        }
      })
    }
    return row[k] === v
  })
}

function applyData(row: any, data: Record<string, any>) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && "decrement" in v) row[k] = (row[k] ?? 0) - v.decrement
    else if (v && typeof v === "object" && "increment" in v) row[k] = (row[k] ?? 0) + v.increment
    else if (v !== undefined) row[k] = v
  }
}

vi.mock("@/lib/prisma", () => {
  const table = (name: string, rows: () => any[], resolve?: (r: any, include: any) => any) => ({
    findMany: vi.fn(async ({ where, include, take }: any = {}) => {
      let out = rows().filter((r) => matches(r, where, name))
      if (take) out = out.slice(0, take)
      return out.map((r) => (resolve ? resolve(r, include) : { ...r }))
    }),
    findFirst: vi.fn(async ({ where, include }: any = {}) => {
      const r = rows().find((x) => matches(x, where, name))
      return r ? (resolve ? resolve(r, include) : { ...r }) : null
    }),
    count: vi.fn(async ({ where }: any = {}) => rows().filter((r) => matches(r, where, name)).length),
    create: vi.fn(async ({ data, include }: any) => {
      const { lineas: _l, ...rest } = data
      const row = { id: ++db.seq, ...rest }
      rows().push(row)
      return resolve ? resolve(row, include) : { ...row }
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      const hit = rows().filter((r) => matches(r, where, name))
      hit.forEach((r) => applyData(r, data))
      return { count: hit.length }
    }),
  })
  const cli = (id: number) => db.clientes.find((c) => c.id === id) ?? null
  const prisma: any = {
    propiedad: table("propiedad", () => db.propiedades, (r, inc) => ({
      ...r,
      propietario: cli(r.propietarioId),
      contratos: inc?.contratos
        ? db.contratos.filter((k) => k.propiedadId === r.id && matches(k, inc.contratos.where)).slice(0, inc.contratos.take ?? 99).map((k) => ({ ...k, inquilino: cli(k.inquilinoId) }))
        : undefined,
      _count: { contratos: db.contratos.filter((k) => k.propiedadId === r.id).length },
    })),
    contratoAlquiler: table("contrato", () => db.contratos, (r, inc) => ({
      ...r,
      propiedad: inc?.propiedad ? db.propiedades.find((p) => p.id === r.propiedadId) : undefined,
      inquilino: inc?.inquilino ? cli(r.inquilinoId) : undefined,
      propietario: inc?.propietario ? cli(r.propietarioId) : undefined,
      empresa: { puntoVenta: 1 },
    })),
    cliente: table("cliente", () => db.clientes),
    factura: table("factura", () => db.facturas),
    cuentaCobrar: table("cuentaCobrar", () => db.cuentas, (r, inc) => ({
      ...r,
      cliente: cli(r.clienteId),
      factura: inc?.factura ? db.facturas.find((f) => f.id === r.facturaId) ?? null : undefined,
    })),
    sistemaLog: table("sistemaLog", () => db.logs),
    $transaction: vi.fn(async (fn: any) => fn(prisma)),
  }
  return { prisma }
})

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: mockAuth,
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ empresaId, ...extra }),
}))
vi.mock("@/lib/inmobiliaria/inmobiliaria-access", () => ({ tieneAccesoInmobiliaria: mockAcceso }))
vi.mock("@/lib/cobros/cobros-service", () => ({ cobrosService: { registrarCobro: mockRegistrarCobro } }))
vi.mock("@/lib/mercadopago/deudor-pago-link", () => ({ resolverLinkPagoDeudor: mockLink }))
vi.mock("@/lib/niche/niche-whatsapp", () => ({ encolarWhatsAppNiche: mockWA }))
vi.mock("@/lib/ops/sistema-log", () => ({ persistSistemaLog: vi.fn().mockResolvedValue(null) }))
vi.mock("@/lib/integrations/connection-service", () => ({ listarConexionesEmpresa: mockConexiones }))

import { GET as getPropiedades, POST as postPropiedades } from "@/app/api/inmobiliaria/propiedades/route"
import { GET as getContratos, POST as postContratos } from "@/app/api/inmobiliaria/contratos/route"
import { GET as getFacturar, POST as postFacturar } from "@/app/api/inmobiliaria/facturar-mes/route"
import { GET as getCobrar, POST as postCobrar } from "@/app/api/inmobiliaria/cobrar-alquiler/route"
import { GET as getPortales } from "@/app/api/inmobiliaria/portales/route"
import {
  alertarAlquileresImpagos,
  alertarContratosPorVencer,
  calcularAjusteAlquiler,
  facturarAlquileresEmpresa,
  facturarAlquileresMensuales,
  periodoAlquilerActual,
} from "@/lib/inmobiliaria/alquileres-service"
import { actualizarEstadoPropiedad, finalizarContrato } from "@/lib/inmobiliaria/inmobiliaria-service"

const url = (p: string) => `http://localhost/api/inmobiliaria/${p}`
const req = (p: string, body?: unknown) =>
  new NextRequest(url(p), body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) })
const loginComo = (empresaId: number) =>
  mockAuth.mockResolvedValue({ ok: true, auth: { empresaId, userId: empresaId, email: "x@x.com", rol: "dueno" } })

const hoy = new Date()
const ayer = new Date(hoy.getTime() - 86_400_000)
const enUnAnio = new Date(hoy.getTime() + 365 * 86_400_000)
const PERIODO = periodoAlquilerActual()

const propiedad = (id: number) => db.propiedades.find((p) => p.id === id)!
const contrato = (id: number) => db.contratos.find((k) => k.id === id)!
const cliente = (id: number) => db.clientes.find((c) => c.id === id)!

beforeEach(() => {
  db.seq = 1000
  db.clientes = [
    { id: 1, empresaId: A, nombre: "Inquilino A", telefono: "111", email: "a@a.com", saldoCuentaCorriente: 0 },
    { id: 2, empresaId: A, nombre: "Propietario A", telefono: "112", email: null, saldoCuentaCorriente: 0 },
    { id: 3, empresaId: B, nombre: "Inquilino B", telefono: "333", email: "b@b.com", saldoCuentaCorriente: 0 },
    { id: 4, empresaId: B, nombre: "Propietario B", telefono: "334", email: null, saldoCuentaCorriente: 0 },
  ]
  db.propiedades = [
    { id: 1, empresaId: A, titulo: "Depto A", direccion: "Calle A 1", tipo: "depto", estado: "disponible", propietarioId: 2 },
    { id: 2, empresaId: B, titulo: "Depto B", direccion: "Calle B 2", tipo: "depto", estado: "alquilada", propietarioId: 4 },
    { id: 3, empresaId: A, titulo: "Local A", direccion: "Calle A 3", tipo: "local", estado: "alquilada", propietarioId: 2 },
  ]
  db.contratos = [
    // B: activo y vigente
    { id: 20, empresaId: B, propiedadId: 2, inquilinoId: 3, propietarioId: 4, montoMensual: 200_000, diaVencimiento: 10, fechaInicio: ayer, fechaFin: enUnAnio, estado: "activo", observaciones: null, ultimoPeriodoFacturado: null },
    // A: activo y vigente
    { id: 10, empresaId: A, propiedadId: 3, inquilinoId: 1, propietarioId: 2, montoMensual: 300_000, diaVencimiento: 5, fechaInicio: ayer, fechaFin: enUnAnio, estado: "activo", observaciones: null, ultimoPeriodoFacturado: null },
  ]
  db.facturas = []
  db.cuentas = [
    { id: 1, clienteId: 1, facturaId: null, saldo: 300_000, montoOriginal: 300_000, estado: "pendiente", fechaVencimiento: ayer, observaciones: "Alquiler 2026-12" },
    { id: 2, clienteId: 3, facturaId: null, saldo: 200_000, montoOriginal: 200_000, estado: "pendiente", fechaVencimiento: ayer, observaciones: "Alquiler 2026-12" },
  ]
  db.logs = []
  loginComo(A)
  mockAcceso.mockReset().mockResolvedValue(true)
  mockRegistrarCobro.mockReset().mockResolvedValue({ reciboId: 7, reciboNumero: "REC-000007" })
  mockLink.mockReset().mockResolvedValue("https://mp.test/pay")
  mockWA.mockReset().mockResolvedValue(true)
  mockConexiones.mockReset().mockResolvedValue([])
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("propiedades", () => {
  it("GET: solo lista y cuenta las propiedades de la empresa", async () => {
    const j = await (await getPropiedades(req("propiedades"))).json()
    expect(j.propiedades.map((p: any) => p.id).sort()).toEqual([1, 3])
    expect(j.resumen.propiedades).toBe(2)
  })

  it("POST crear: camino feliz con propietario propio", async () => {
    const res = await postPropiedades(req("propiedades", { titulo: "PH", direccion: "X 1", propietarioId: 2 }))
    expect(res.status).toBe(201)
    expect(db.propiedades.at(-1)).toMatchObject({ empresaId: A, titulo: "PH", propietarioId: 2 })
  })

  it("POST crear A→B: propietario de otra empresa → 404 y no crea nada", async () => {
    const n = db.propiedades.length
    const res = await postPropiedades(req("propiedades", { titulo: "PH", direccion: "X 1", propietarioId: 4 }))
    expect(res.status).toBe(404)
    expect(db.propiedades).toHaveLength(n)
  })

  it("POST estado: camino feliz", async () => {
    const res = await postPropiedades(req("propiedades", { action: "estado", id: 1, estado: "reservada" }))
    expect(res.status).toBe(200)
    expect(propiedad(1).estado).toBe("reservada")
  })

  it("POST estado A→B: propiedad de otra empresa → 404 y queda intacta", async () => {
    const res = await postPropiedades(req("propiedades", { action: "estado", id: 2, estado: "disponible" }))
    expect(res.status).toBe(404)
    expect(propiedad(2).estado).toBe("alquilada")
  })

  it("POST estado inválido → 400 (antes explotaba en 500)", async () => {
    const res = await postPropiedades(req("propiedades", { action: "estado", id: 1, estado: "inventado" }))
    expect(res.status).toBe(400)
    expect(propiedad(1).estado).toBe("disponible")
  })

  it("sin módulo inmobiliaria → 403 y no escribe", async () => {
    mockAcceso.mockResolvedValue(false)
    expect((await getPropiedades(req("propiedades"))).status).toBe(403)
    expect((await postPropiedades(req("propiedades", { action: "estado", id: 1, estado: "reservada" }))).status).toBe(403)
    expect(propiedad(1).estado).toBe("disponible")
  })

  it("el service rechaza estado de propiedad ajena aunque se llame directo", async () => {
    await expect(actualizarEstadoPropiedad(A, 2, "disponible")).rejects.toThrow("Propiedad no encontrada")
    expect(propiedad(2).estado).toBe("alquilada")
  })
})

describe("contratos", () => {
  it("GET: solo contratos de la empresa", async () => {
    const j = await (await getContratos(req("contratos"))).json()
    expect(j.map((k: any) => k.id)).toEqual([10])
  })

  it("POST crear: camino feliz → 201, propiedad alquilada y contrato de la empresa", async () => {
    const res = await postContratos(req("contratos", { propiedadId: 1, inquilinoId: 1, montoMensual: 400_000, fechaInicio: "2026-12-01", fechaFin: "2027-12-01" }))
    expect(res.status).toBe(201)
    expect(db.contratos.at(-1)).toMatchObject({ empresaId: A, propiedadId: 1, inquilinoId: 1, propietarioId: 2, estado: "activo" })
    expect(propiedad(1).estado).toBe("alquilada")
  })

  it.each([
    ["propiedad de B", { propiedadId: 2, inquilinoId: 1 }],
    ["inquilino de B", { propiedadId: 1, inquilinoId: 3 }],
    ["propietario de B", { propiedadId: 1, inquilinoId: 1, propietarioId: 4 }],
  ])("POST crear A→B (%s) → 404 y no crea contrato ni toca la propiedad", async (_n, ids) => {
    const nC = db.contratos.length
    const res = await postContratos(req("contratos", { ...ids, montoMensual: 400_000, fechaInicio: "2026-12-01", fechaFin: "2027-12-01" }))
    expect(res.status).toBe(404)
    expect(db.contratos).toHaveLength(nC)
    expect(propiedad(1).estado).toBe("disponible")
    expect(propiedad(2).estado).toBe("alquilada")
  })

  it("POST crear en paralelo sobre la misma propiedad: solo uno gana (no hay dos contratos activos)", async () => {
    const body = { propiedadId: 1, inquilinoId: 1, montoMensual: 400_000, fechaInicio: "2026-12-01", fechaFin: "2027-12-01" }
    const res = await Promise.all([postContratos(req("contratos", body)), postContratos(req("contratos", body))])
    expect(res.map((r) => r.status).sort()).toEqual([201, 400])
    expect(db.contratos.filter((k) => k.propiedadId === 1 && k.estado === "activo")).toHaveLength(1)
  })

  it("POST crear con día de vencimiento fuera de 1–28 → 400", async () => {
    const res = await postContratos(req("contratos", { propiedadId: 1, inquilinoId: 1, montoMensual: 1, diaVencimiento: 31, fechaInicio: "2026-12-01", fechaFin: "2027-12-01" }))
    expect(res.status).toBe(400)
    expect(db.contratos).toHaveLength(2)
  })

  it("POST finalizar: camino feliz libera la propiedad", async () => {
    const res = await postContratos(req("contratos", { action: "finalizar", id: 10 }))
    expect(res.status).toBe(200)
    expect(contrato(10).estado).toBe("finalizado")
    expect(propiedad(3).estado).toBe("disponible")
  })

  it("POST finalizar A→B → 404 y ni el contrato ni la propiedad de B cambian", async () => {
    const res = await postContratos(req("contratos", { action: "finalizar", id: 20 }))
    expect(res.status).toBe(404)
    expect(contrato(20).estado).toBe("activo")
    expect(propiedad(2).estado).toBe("alquilada")
    await expect(finalizarContrato(A, 20)).rejects.toThrow("Contrato no encontrado")
  })

  it("finalizar dos veces no libera una propiedad que ya se re-alquiló", async () => {
    await postContratos(req("contratos", { action: "finalizar", id: 10 }))
    await postContratos(req("contratos", { propiedadId: 3, inquilinoId: 1, montoMensual: 500_000, fechaInicio: "2026-12-01", fechaFin: "2027-12-01" }))
    expect(propiedad(3).estado).toBe("alquilada")
    const otra = await postContratos(req("contratos", { action: "finalizar", id: 10 }))
    expect(otra.status).toBe(200)
    expect(propiedad(3).estado).toBe("alquilada")
  })

  it("POST ajustar: camino feliz (ICL +20%)", async () => {
    const res = await postContratos(req("contratos", { action: "ajustar", id: 10, indice: "icl", porcentajeAjuste: 20 }))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, indice: "ICL", montoAnterior: 300_000, montoNuevo: 360_000 })
    expect(contrato(10).montoMensual).toBe(360_000)
  })

  it("POST ajustar A→B → 404 y el canon de B no cambia", async () => {
    const res = await postContratos(req("contratos", { action: "ajustar", id: 20, indice: "ICL", porcentajeAjuste: 50 }))
    expect(res.status).toBe(404)
    expect(contrato(20).montoMensual).toBe(200_000)
  })

  it("POST ajustar sobre contrato finalizado → 404", async () => {
    contrato(10).estado = "finalizado"
    expect((await postContratos(req("contratos", { action: "ajustar", id: 10, porcentajeAjuste: 10 }))).status).toBe(404)
    expect(contrato(10).montoMensual).toBe(300_000)
  })

  it("POST ajustar en paralelo (doble clic): se aplica una sola vez", async () => {
    const mk = () => postContratos(req("contratos", { action: "ajustar", id: 10, indice: "IPC", porcentajeAjuste: 10 }))
    const res = await Promise.all([mk(), mk()])
    expect(res.map((r) => r.status).sort()).toEqual([200, 400])
    expect(contrato(10).montoMensual).toBe(330_000)
  })
})

describe("ajuste ICL/IPC (fórmula)", () => {
  it("monto × (1 + %/100) redondeado a peso; el % lo informa el usuario (no hay fuente de índice en el sistema)", () => {
    expect(calcularAjusteAlquiler(250_000, 18.5)).toMatchObject({ montoNuevo: 296_250, diferencia: 46_250 })
    expect(calcularAjusteAlquiler(100_000, 3.333)).toMatchObject({ montoNuevo: 103_333 })
    expect(calcularAjusteAlquiler(333_333.33, 10).montoAnterior).toBe(333_333.33)
  })
  it("rechaza porcentaje 0, negativo, NaN o > 500 y monto no positivo", () => {
    for (const p of [0, -5, Number.NaN, 501]) expect(() => calcularAjusteAlquiler(100_000, p)).toThrow()
    expect(() => calcularAjusteAlquiler(0, 10)).toThrow("Monto actual inválido")
  })
})

describe("facturar-mes", () => {
  it("GET: el preview cuenta solo contratos de la empresa", async () => {
    const j = await (await getFacturar(req("facturar-mes"))).json()
    expect(j).toEqual({ periodo: PERIODO, pendientes: 1 })
  })

  it("POST: camino feliz factura solo a la empresa (CxC, saldo del inquilino y período) y no toca a B", async () => {
    const res = await postFacturar(req("facturar-mes", {}))
    expect(await res.json()).toMatchObject({ periodo: PERIODO, generados: 1, omitidos: 0, errores: [] })
    expect(db.facturas).toHaveLength(1)
    expect(db.facturas[0]).toMatchObject({ empresaId: A, clienteId: 1, total: 300_000 })
    expect(db.cuentas.filter((c) => c.facturaId === db.facturas[0].id)).toHaveLength(1)
    expect(cliente(1).saldoCuentaCorriente).toBe(-300_000)
    expect(contrato(10).ultimoPeriodoFacturado).toBe(PERIODO)
    // B intacta
    expect(contrato(20).ultimoPeriodoFacturado).toBeNull()
    expect(cliente(3).saldoCuentaCorriente).toBe(0)
  })

  it("POST dos veces y dos corridas en paralelo: no duplica factura ni deuda", async () => {
    await postFacturar(req("facturar-mes", {}))
    const segunda = await (await postFacturar(req("facturar-mes", {}))).json()
    expect(segunda.generados).toBe(0)
    contrato(10).ultimoPeriodoFacturado = null
    cliente(1).saldoCuentaCorriente = 0
    db.facturas = []
    const [r1, r2] = await Promise.all([facturarAlquileresEmpresa(A, PERIODO), facturarAlquileresEmpresa(A, PERIODO)])
    expect(r1.generados + r2.generados).toBe(1)
    expect(db.facturas).toHaveLength(1)
    expect(cliente(1).saldoCuentaCorriente).toBe(-300_000)
  })

  it("contrato de A con inquilino de B (dato corrupto): se omite y no se endeuda al cliente de B", async () => {
    contrato(10).inquilinoId = 3
    const r = await facturarAlquileresEmpresa(A, PERIODO)
    expect(r).toMatchObject({ generados: 0, omitidos: 1 })
    expect(r.errores[0]).toContain("otra empresa")
    expect(db.facturas).toHaveLength(0)
    expect(cliente(3).saldoCuentaCorriente).toBe(0)
    expect(contrato(10).ultimoPeriodoFacturado).toBeNull()
  })

  it("empresaId inválido (0/NaN) no degrada a corrida global", async () => {
    await expect(facturarAlquileresEmpresa(0, PERIODO)).rejects.toThrow("empresaId inválido")
    await expect(facturarAlquileresMensuales(PERIODO, 0)).rejects.toThrow("empresaId inválido")
    await expect(facturarAlquileresMensuales(PERIODO, Number.NaN)).rejects.toThrow("empresaId inválido")
    expect(db.facturas).toHaveLength(0)
  })

  it("cron global (sin empresaId) factura cada contrato a su propia empresa", async () => {
    const r = await facturarAlquileresMensuales(PERIODO)
    expect(r.generados).toBe(2)
    expect(db.facturas.map((f) => [f.empresaId, f.clienteId]).sort()).toEqual([[A, 1], [B, 3]])
    expect(cliente(1).saldoCuentaCorriente).toBe(-300_000)
    expect(cliente(3).saldoCuentaCorriente).toBe(-200_000)
  })

  it("período inválido → 400 y no factura", async () => {
    for (const periodo of ["2026-13", "2026-00", "26-1", 202612]) {
      expect((await postFacturar(req("facturar-mes", { periodo }))).status).toBe(400)
    }
    expect(db.facturas).toHaveLength(0)
  })

  it("sin módulo → 403", async () => {
    mockAcceso.mockResolvedValue(false)
    expect((await postFacturar(req("facturar-mes", {}))).status).toBe(403)
    expect((await getFacturar(req("facturar-mes"))).status).toBe(403)
  })
})

describe("cobrar-alquiler", () => {
  it("GET: solo CxC de alquiler de clientes de la empresa", async () => {
    const j = await (await getCobrar(req("cobrar-alquiler"))).json()
    expect(j.map((r: any) => r.cuentaCobrarId)).toEqual([1])
  })

  it("cobrar: camino feliz registra el recibo con ids de la empresa", async () => {
    const res = await postCobrar(req("cobrar-alquiler", { action: "cobrar", cuentaCobrarId: 1 }))
    expect(await res.json()).toMatchObject({ ok: true, reciboId: 7 })
    expect(mockRegistrarCobro).toHaveBeenCalledWith(expect.objectContaining({ empresaId: A, clienteId: 1, items: [{ cuentaCobrarId: 1, monto: 300_000 }] }))
  })

  it("link_pago y avisar: caminos felices", async () => {
    expect(await (await postCobrar(req("cobrar-alquiler", { action: "link_pago", cuentaCobrarId: 1 }))).json()).toMatchObject({ ok: true, linkPago: "https://mp.test/pay" })
    expect((await postCobrar(req("cobrar-alquiler", { action: "avisar", cuentaCobrarId: 1 }))).status).toBe(200)
    expect(mockWA).toHaveBeenCalledWith(expect.objectContaining({ empresaId: A, telefono: "111" }))
  })

  it.each(["cobrar", "link_pago", "avisar"])("%s A→B (CxC de un inquilino de otra empresa) → 404 sin efectos", async (action) => {
    const res = await postCobrar(req("cobrar-alquiler", { action, cuentaCobrarId: 2 }))
    expect(res.status).toBe(404)
    expect(mockRegistrarCobro).not.toHaveBeenCalled()
    expect(mockLink).not.toHaveBeenCalled()
    expect(mockWA).not.toHaveBeenCalled()
  })

  it("sin cuentaCobrarId → 400; sin módulo → 403", async () => {
    expect((await postCobrar(req("cobrar-alquiler", { action: "cobrar" }))).status).toBe(400)
    mockAcceso.mockResolvedValue(false)
    expect((await postCobrar(req("cobrar-alquiler", { action: "cobrar", cuentaCobrarId: 1 }))).status).toBe(403)
    expect(mockRegistrarCobro).not.toHaveBeenCalled()
  })
})

describe("portales", () => {
  it("GET: lee solo las conexiones de la empresa autenticada", async () => {
    mockConexiones.mockResolvedValue([{ integracionId: "portal_argenprop", estado: "conectado", cuentaExterna: "x", ultimaSyncAt: null }])
    const j = await (await getPortales(req("portales"))).json()
    expect(mockConexiones).toHaveBeenCalledWith(A)
    expect(j.conectados).toBe(1)
    loginComo(B)
    mockConexiones.mockResolvedValue([])
    expect((await (await getPortales(req("portales"))).json()).conectados).toBe(0)
    expect(mockConexiones).toHaveBeenLastCalledWith(B)
  })

  it("sin sesión → 401", async () => {
    const { NextResponse } = await import("next/server")
    mockAuth.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "No autorizado" }, { status: 401 }) })
    expect((await getPortales(req("portales"))).status).toBe(401)
    expect(mockConexiones).not.toHaveBeenCalled()
  })
})

describe("jobs de alertas (cron global): contactos por relación", () => {
  it("no escribe por WhatsApp a un inquilino/propietario de otra empresa del contrato", async () => {
    contrato(10).fechaFin = new Date(Date.now() + 5 * 86_400_000)
    contrato(10).inquilinoId = 3 // cliente de B
    contrato(10).propietarioId = 4 // cliente de B
    const r = await alertarContratosPorVencer(30)
    expect(mockWA).not.toHaveBeenCalled()
    expect(r.alertas).toBe(1) // el aviso interno al estudio igual se registra
  })

  it("contrato propio: avisa a inquilino y propietario de la misma empresa", async () => {
    contrato(10).fechaFin = new Date(Date.now() + 5 * 86_400_000)
    await alertarContratosPorVencer(30)
    expect(mockWA).toHaveBeenCalledTimes(2)
    expect(mockWA.mock.calls.every(([a]) => a.empresaId === A)).toBe(true)
  })

  it("impagos: ignora una CxC cuya factura es de otra empresa", async () => {
    db.facturas.push({ id: 900, empresaId: B, total: 300_000, observaciones: "x" })
    db.cuentas[0].facturaId = 900
    const r = await alertarAlquileresImpagos()
    expect(mockWA.mock.calls.map(([a]) => a.empresaId)).toEqual([B]) // solo la CxC #2, de B y consistente
    expect(r.avisados).toBe(1)
  })
})
