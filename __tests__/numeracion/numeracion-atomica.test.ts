/**
 * Numeración atómica por empresa — asientos, recibos, órdenes de pago y numerador.
 * Prisma en memoria con transacciones, undo y locks de fila (__tests__/agro/helpers/fake-agro-db.ts).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/lib/prisma", async () => {
  const { fakeAgroDb } = await import("../agro/helpers/fake-agro-db")
  return { prisma: fakeAgroDb.client, default: fakeAgroDb.client }
})

// ── dependencias de cobros/pagos que no son parte de lo que se prueba
vi.mock("@/lib/events/event-bus", () => ({ eventBus: { emit: vi.fn(async () => undefined), on: vi.fn() } }))
vi.mock("@/lib/contabilidad/periodo-fiscal-service", () => ({
  periodoFiscalService: { validarPeriodoAbierto: vi.fn(async () => undefined) },
}))
vi.mock("@/lib/contabilidad/medio-pago-cuentas", () => ({
  resolveCuentaCobro: vi.fn(async () => "1.1 Caja"),
  resolveCuentaPago: vi.fn(async () => "1.1 Caja"),
}))
vi.mock("@/lib/contabilidad/movimiento-builder", () => ({
  buildMovimientosConCentro: vi.fn(async () => []),
}))
vi.mock("@/lib/impuestos/retencion-calculo-service", () => ({
  calcularRetencionesCobroSufridas: vi.fn(async () => ({ aplicadas: false, retencionIVA: 0, retencionGanancias: 0, retencionIIBB: 0, detalle: [] })),
  calcularRetencionesPago: vi.fn(async () => ({ aplicadas: false, retencionIVA: 0, retencionGanancias: 0, retencionIIBB: 0, detalle: [] })),
}))
vi.mock("@/lib/config/parametro-service", async (orig) => ({
  ...(await orig<typeof import("@/lib/config/parametro-service")>()),
  getCuentaLabel: vi.fn(async (_e: number, _t: string, _c: string, cod: string, nom: string) => `${cod} ${nom}`),
}))

import { fakeAgroDb as db } from "../agro/helpers/fake-agro-db"
import { buildMovimientosConCentro } from "@/lib/contabilidad/movimiento-builder"
import { siguienteNumeroAsiento } from "@/lib/numeracion/asiento-numero"
import { formatearNumeroDoc, parsearSecuenciaDoc, siguienteNumeroRecibo, siguienteNumeroOrdenPago } from "@/lib/numeracion/documento-numero"
import { CobrosService } from "@/lib/cobros/cobros-service"
import { PagosService } from "@/lib/pagos/pagos-service"
import { proximoNumero } from "@/lib/config/parametro-service"
import { plantillaAsientoService } from "@/lib/contabilidad/plantilla-asiento-service"
import { CuentasService } from "@/lib/cc-cp/cuentas-service"

const E1 = 1
const E2 = 2
const asientos = (empresaId: number) =>
  db.rows("asientoContable").filter((a) => a.empresaId === empresaId).map((a) => a.numero as number).sort((a, b) => a - b)
const seq = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

let cli1: any, cli2: any, prov1: any, prov2: any

beforeEach(() => {
  db.reset()
  vi.clearAllMocks()
  cli1 = db.seed("cliente", { empresaId: E1, nombre: "Cliente 1" })
  cli2 = db.seed("cliente", { empresaId: E2, nombre: "Cliente 2" })
  prov1 = db.seed("proveedor", { empresaId: E1, nombre: "Prov 1", cuit: "30-1" })
  prov2 = db.seed("proveedor", { empresaId: E2, nombre: "Prov 2", cuit: "30-2" })
})

const cuentaCobrar = (empresaId: number, clienteId: number, saldo = 1_000_000) =>
  db.seed("cuentaCobrar", { empresaId, clienteId, saldo, montoPagado: 0 })
const cuentaPagar = (empresaId: number, proveedorId: number, saldo = 1_000_000) =>
  db.seed("cuentaPagar", { empresaId, proveedorId, saldo, montoPagado: 0 })

const cobro = (empresaId: number, clienteId: number, cc: any, monto = 100) =>
  new CobrosService().registrarCobro({ empresaId, clienteId, items: [{ cuentaCobrarId: cc.id, monto }], medioPago: "efectivo" })
const pago = (empresaId: number, proveedorId: number, cp: any, monto = 100) =>
  new PagosService().registrarPago({ empresaId, proveedorId, items: [{ cuentaPagarId: cp.id, monto }], medioPago: "transferencia" })

describe("formato y parseo de números de documento", () => {
  it("REC-E{empresa}-NNNNNN y OP-E{empresa}-NNNNNN; entiende los formatos previos", () => {
    expect(formatearNumeroDoc("REC", 3, 12)).toBe("REC-E3-000012")
    expect(formatearNumeroDoc("OP", 10, 1)).toBe("OP-E10-000001")
    expect(parsearSecuenciaDoc("REC-E3-000012", "REC")).toBe(12)
    expect(parsearSecuenciaDoc("REC-000123", "REC")).toBe(123) // legacy: id global + 1
    expect(parsearSecuenciaDoc("00000130", "REC")).toBe(130) // legacy cuentas-service
    expect(parsearSecuenciaDoc("REC-FIADO-000500", "REC")).toBe(0) // otra serie, no cuenta
    expect(parsearSecuenciaDoc("OP-000007", "REC")).toBe(0)
    expect(parsearSecuenciaDoc(null, "OP")).toBe(0)
  })
})

describe("asientos — una secuencia por empresa compartida por todos los generadores", () => {
  it("40 asientos concurrentes en dos empresas: sin repetidos y correlativos independientes", async () => {
    const emitir = (empresaId: number) =>
      db.client.$transaction(async (tx: any) => {
        const numero = await siguienteNumeroAsiento(tx, empresaId)
        await tx.asientoContable.create({ data: { empresaId, numero } })
        return numero
      })
    await Promise.all([...Array.from({ length: 20 }, () => emitir(E1)), ...Array.from({ length: 20 }, () => emitir(E2))])
    expect(asientos(E1)).toEqual(seq(20))
    expect(asientos(E2)).toEqual(seq(20))
  })

  it("continuidad: usa el máximo existente de ESA empresa como piso y no mezcla con otra", async () => {
    db.seed("asientoContable", { empresaId: E1, numero: 500 })
    db.seed("asientoContable", { empresaId: E2, numero: 7 })
    const next = (e: number) => db.client.$transaction((tx: any) => siguienteNumeroAsiento(tx, e))
    expect(await next(E1)).toBe(501)
    expect(await next(E2)).toBe(8) // con el findFirst global anterior hubiera dado 501
  })

  it("si un servicio legacy emite un número por fuera de la secuencia, la secuencia salta y no lo repite", async () => {
    const next = (e: number) => db.client.$transaction((tx: any) => siguienteNumeroAsiento(tx, e))
    expect(await next(E1)).toBe(1)
    db.seed("asientoContable", { empresaId: E1, numero: 50 })
    expect(await next(E1)).toBe(51)
  })

  it("rollback: si la transacción falla no se consume el número (sin huecos)", async () => {
    await expect(
      db.client.$transaction(async (tx: any) => {
        await siguienteNumeroAsiento(tx, E1)
        throw new Error("falla después de tomar el número")
      }),
    ).rejects.toThrow()
    expect(await db.client.$transaction((tx: any) => siguienteNumeroAsiento(tx, E1))).toBe(1)
  })

  it("plantilla de asiento + cobros concurrentes comparten el correlativo (sin repetidos)", async () => {
    db.seed("plantillaAsiento", { id: 99, nombre: "Plantilla", tipoAsientoId: null, lineas: [] })
    const cc = cuentaCobrar(E1, cli1.id)
    await Promise.all([
      ...Array.from({ length: 5 }, () => plantillaAsientoService.generarDesdePlantilla(99, {}, new Date(), "x", E1)),
      ...Array.from({ length: 5 }, () => cobro(E1, cli1.id, cc)),
    ])
    expect(asientos(E1)).toEqual(seq(10))
  })
})

describe("cobros — recibo y asiento adentro de la transacción", () => {
  it("12 cobros concurrentes de dos empresas: sin P2002, recibos únicos globales y correlativos por empresa", async () => {
    const cc1 = cuentaCobrar(E1, cli1.id)
    const cc2 = cuentaCobrar(E2, cli2.id)
    const res = await Promise.all([
      ...Array.from({ length: 6 }, () => cobro(E1, cli1.id, cc1)),
      ...Array.from({ length: 6 }, () => cobro(E2, cli2.id, cc2)),
    ])
    const numeros = res.map((r) => r.reciboNumero)
    expect(new Set(numeros).size).toBe(12)
    expect(numeros.filter((n) => n.startsWith("REC-E1-")).sort()).toEqual(seq(6).map((i) => formatearNumeroDoc("REC", E1, i)))
    expect(numeros.filter((n) => n.startsWith("REC-E2-")).sort()).toEqual(seq(6).map((i) => formatearNumeroDoc("REC", E2, i)))
    expect(asientos(E1)).toEqual(seq(6))
    expect(asientos(E2)).toEqual(seq(6))
  })

  it("el asiento de una empresa ya no continúa del máximo GLOBAL (cobros-service:241 anterior)", async () => {
    db.seed("asientoContable", { empresaId: E1, numero: 900 })
    const cc2 = cuentaCobrar(E2, cli2.id)
    await cobro(E2, cli2.id, cc2)
    expect(asientos(E2)).toEqual([1])
  })

  it("continuidad desde recibos existentes (formatos previos) de la misma empresa, ignorando otras series y empresas", async () => {
    db.seed("recibo", { empresaId: E1, clienteId: cli1.id, numero: "REC-000123" })
    db.seed("recibo", { empresaId: E1, clienteId: cli1.id, numero: "00000130" })
    db.seed("recibo", { empresaId: E1, clienteId: cli1.id, numero: "REC-FIADO-000500" })
    db.seed("recibo", { empresaId: E2, clienteId: cli2.id, numero: "REC-000999" })
    const cc1 = cuentaCobrar(E1, cli1.id)
    const cc2 = cuentaCobrar(E2, cli2.id)
    expect((await cobro(E1, cli1.id, cc1)).reciboNumero).toBe("REC-E1-000131")
    expect((await cobro(E1, cli1.id, cc1)).reciboNumero).toBe("REC-E1-000132")
    expect((await cobro(E2, cli2.id, cc2)).reciboNumero).toBe("REC-E2-001000")
  })

  it("rollback: si el cobro falla después de tomar el número, no se consume ni el recibo ni el asiento", async () => {
    const cc = cuentaCobrar(E1, cli1.id)
    vi.mocked(buildMovimientosConCentro).mockRejectedValueOnce(new Error("falla contable"))
    await expect(cobro(E1, cli1.id, cc)).rejects.toThrow("falla contable")
    expect(db.rows("recibo")).toHaveLength(0)
    expect(db.rows("asientoContable")).toHaveLength(0)
    expect(cc.saldo).toBe(1_000_000) // el saldo también se revirtió
    const ok = await cobro(E1, cli1.id, cc)
    expect(ok.reciboNumero).toBe("REC-E1-000001")
    expect(asientos(E1)).toEqual([1])
  })

  it("cobros concurrentes del MISMO cliente no repiten número (antes: max(id global)+1 fuera de la tx)", async () => {
    const cc = cuentaCobrar(E1, cli1.id)
    const res = await Promise.all(Array.from({ length: 10 }, () => cobro(E1, cli1.id, cc)))
    expect(new Set(res.map((r) => r.reciboNumero)).size).toBe(10)
    expect(db.rows("recibo")).toHaveLength(10)
  })
})

describe("pagos — OP y asiento adentro de la transacción", () => {
  it("12 pagos concurrentes de dos empresas: OP únicas globales, correlativos por empresa, asientos por empresa", async () => {
    const cp1 = cuentaPagar(E1, prov1.id)
    const cp2 = cuentaPagar(E2, prov2.id)
    const res = await Promise.all([
      ...Array.from({ length: 6 }, () => pago(E1, prov1.id, cp1)),
      ...Array.from({ length: 6 }, () => pago(E2, prov2.id, cp2)),
    ])
    const numeros = res.map((r) => r.ordenPagoNumero)
    expect(new Set(numeros).size).toBe(12)
    expect(numeros.filter((n) => n.startsWith("OP-E1-")).sort()).toEqual(seq(6).map((i) => formatearNumeroDoc("OP", E1, i)))
    expect(numeros.filter((n) => n.startsWith("OP-E2-")).sort()).toEqual(seq(6).map((i) => formatearNumeroDoc("OP", E2, i)))
    expect(asientos(E1)).toEqual(seq(6))
    expect(asientos(E2)).toEqual(seq(6))
  })

  it("continuidad desde OP existentes y rollback sin consumir número", async () => {
    db.seed("ordenPago", { empresaId: E1, proveedorId: prov1.id, numero: "OP-000040" })
    const cp = cuentaPagar(E1, prov1.id)
    vi.mocked(buildMovimientosConCentro).mockRejectedValueOnce(new Error("falla contable"))
    await expect(pago(E1, prov1.id, cp)).rejects.toThrow("falla contable")
    expect(db.rows("ordenPago")).toHaveLength(1)
    expect((await pago(E1, prov1.id, cp)).ordenPagoNumero).toBe("OP-E1-000041")
  })
})

describe("cuentas-service — recibo / OP por empresa", () => {
  it("aplicarRecibo y aplicarOrdenPago usan REC-E / OP-E y fallan si el cliente/proveedor no existe", async () => {
    const cc = cuentaCobrar(E1, cli1.id)
    const cp = cuentaPagar(E2, prov2.id)
    const svc = new CuentasService()
    await Promise.all([
      svc.aplicarRecibo(cli1.id, [{ cuentaCobrarId: cc.id, monto: 10 }]),
      svc.aplicarRecibo(cli1.id, [{ cuentaCobrarId: cc.id, monto: 10 }]),
      svc.aplicarOrdenPago(prov2.id, [{ cuentaPagarId: cp.id, monto: 10 }]),
    ])
    expect(db.rows("recibo").map((r) => r.numero).sort()).toEqual(["REC-E1-000001", "REC-E1-000002"])
    expect(db.rows("ordenPago").map((r) => r.numero)).toEqual(["OP-E2-000001"])
    await expect(svc.aplicarRecibo(9999, [{ cuentaCobrarId: cc.id, monto: 1 }])).rejects.toThrow("Cliente no encontrado")
    await expect(svc.aplicarOrdenPago(9999, [{ cuentaPagarId: cp.id, monto: 1 }])).rejects.toThrow("Proveedor no encontrado")
  })
})

describe("numerador (proximoNumero) atómico", () => {
  it("20 llamadas concurrentes sobre un numerador existente: sin repetidos, formato intacto", async () => {
    db.seed("numerador", { empresaId: E1, tipoDocumento: "remito", prefijo: "REM", ultimoNumero: 10, digitos: 6, sucursal: "0001" })
    const res = await Promise.all(Array.from({ length: 20 }, () => proximoNumero(E1, "remito", "0001")))
    expect(res.map((r) => r.numero).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => 11 + i))
    expect(res.find((r) => r.numero === 11)?.formateado).toBe("REM-0001-000011")
    expect(db.rows("numerador")[0].ultimoNumero).toBe(30)
  })

  it("primer uso concurrente con sucursal NULL: un solo numerador, números 1..N, formato PREF-000001", async () => {
    const res = await Promise.all(Array.from({ length: 12 }, () => proximoNumero(E1, "presupuesto")))
    expect(res.map((r) => r.numero).sort((a, b) => a - b)).toEqual(seq(12))
    expect(res.find((r) => r.numero === 1)?.formateado).toBe("PRES-000001")
    expect(db.rows("numerador").filter((n) => n.empresaId === E1)).toHaveLength(1)
  })

  it("dos empresas tienen numeradores independientes", async () => {
    await Promise.all([proximoNumero(E1, "remito"), proximoNumero(E1, "remito"), proximoNumero(E2, "remito")])
    const por = (e: number) => db.rows("numerador").find((n) => n.empresaId === e)!.ultimoNumero
    expect(por(E1)).toBe(2)
    expect(por(E2)).toBe(1)
  })
})

describe("recibos / OP — helpers directos", () => {
  it("20 recibos y 20 OP concurrentes de la misma empresa: sin repetidos", async () => {
    const r = await Promise.all(Array.from({ length: 20 }, () => db.client.$transaction((tx: any) => siguienteNumeroRecibo(tx, E1))))
    const o = await Promise.all(Array.from({ length: 20 }, () => db.client.$transaction((tx: any) => siguienteNumeroOrdenPago(tx, E1))))
    expect(new Set(r).size).toBe(20)
    expect(new Set(o).size).toBe(20)
  })
})
