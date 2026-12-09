/**
 * Agro Fase 0 — servicio de granos sobre Prisma en memoria con transacciones,
 * locks de fila y unicidad (ver helpers/fake-agro-db.ts).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/lib/prisma", async () => {
  const { fakeAgroDb } = await import("./helpers/fake-agro-db")
  return { prisma: fakeAgroDb.client, default: fakeAgroDb.client }
})

import { fakeAgroDb as db } from "./helpers/fake-agro-db"
import { agroService, AgroError, parsearSecuenciaAgro } from "@/lib/agro/agro-service"
import { siguienteNumeroEmpresa } from "@/lib/numeracion/secuencia-empresa"

const E1 = 1
const E2 = 2
const ANIO = new Date().getFullYear()

let soja1: any, soja2: any, silo1: any, siloOtro: any, prov1: any, prov2: any, cli2: any

beforeEach(() => {
  db.reset()
  soja1 = db.seed("agroGrano", { empresaId: E1, codigo: "SOJ", nombre: "Soja" })
  soja2 = db.seed("agroGrano", { empresaId: E2, codigo: "SOJ", nombre: "Soja" })
  silo1 = db.seed("agroSilo", { empresaId: E1, nombre: "Silo A", capacidadTn: 50, stockActualTn: 0, granoId: soja1.id })
  siloOtro = db.seed("agroSilo", { empresaId: E2, nombre: "Silo B", capacidadTn: 500, stockActualTn: 100, granoId: soja2.id })
  prov1 = db.seed("proveedor", { empresaId: E1, nombre: "Productor 1", cuit: "20-1" })
  prov2 = db.seed("proveedor", { empresaId: E2, nombre: "Productor 2", cuit: "20-2" })
  cli2 = db.seed("cliente", { empresaId: E2, nombre: "Exportadora" })
})

/** kg brutos para que el neto sea `tn` toneladas con tara 0 */
const ticket = (extra: Record<string, unknown>) => ({ tipo: "entrada" as const, granoId: soja1.id, pesoBruto: 10_000, tara: 0, ...extra })

async function esperarError(p: Promise<unknown>, status: number, texto?: RegExp) {
  const err = await p.then(() => null, (e) => e)
  expect(err).toBeInstanceOf(AgroError)
  expect((err as AgroError).status).toBe(status)
  if (texto) expect((err as AgroError).message).toMatch(texto)
}

describe("Agro Fase 0 — aislamiento por empresa (404)", () => {
  it("ticket con grano, silo, contrato o proveedor de otra empresa → 404 y sin efectos", async () => {
    const ctrOtro = db.seed("agroContrato", { empresaId: E2, numero: "CTR-X", tipo: "compra", granoId: soja2.id, campana: "25/26", toneladasPactadas: 100 })
    await esperarError(agroService.crearTicket(E1, ticket({ granoId: soja2.id })), 404, /Grano/)
    await esperarError(agroService.crearTicket(E1, ticket({ siloId: siloOtro.id })), 404, /Silo/)
    await esperarError(agroService.crearTicket(E1, ticket({ contratoId: ctrOtro.id })), 404, /Contrato/)
    await esperarError(agroService.crearTicket(E1, ticket({ proveedorId: prov2.id })), 404, /Proveedor/)
    expect(db.rows("agroTicketBalanza")).toHaveLength(0)
    expect(siloOtro.stockActualTn).toBe(100)
    expect(ctrOtro.toneladasEntregadas).toBe(0)
  })

  it("contrato con cliente/proveedor ajeno y liquidación sobre contrato ajeno → 404", async () => {
    await esperarError(agroService.crearContrato(E1, { tipo: "venta", granoId: soja1.id, clienteId: cli2.id, campana: "25/26", toneladasPactadas: 10 }), 404, /Cliente/)
    await esperarError(agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, proveedorId: prov2.id, campana: "25/26", toneladasPactadas: 10 }), 404, /Proveedor/)
    const ctrOtro = db.seed("agroContrato", { empresaId: E2, numero: "CTR-Y", tipo: "compra", granoId: soja2.id, proveedorId: prov2.id, campana: "25/26", toneladasPactadas: 100 })
    await esperarError(agroService.crearLiquidacion(E1, { contratoId: ctrOtro.id, proveedorId: prov1.id, campana: "25/26", toneladasLiquidadas: 1, precioUnitario: 100 }), 404, /Contrato/)
    await esperarError(agroService.resumenProductor(E1, prov2.id), 404, /Proveedor/)
    await esperarError(agroService.guardarPrecio(E1, { granoId: soja2.id, posicion: "disp", precio: 1, moneda: "ARS", fuente: "manual" }), 404)
    await esperarError(agroService.crearSilo(E1, { nombre: "Nuevo", capacidadTn: 10, granoId: soja2.id }), 404)
    await esperarError(agroService.crearLote(E1, { nombre: "L1", superficieHa: 10, proveedorId: prov2.id }), 404)
    expect(db.rows("agroContrato")).toHaveLength(1)
    expect(db.rows("agroLiquidacion")).toHaveLength(0)
  })

  it("los listados sólo devuelven datos de la empresa", async () => {
    db.seed("agroContrato", { empresaId: E2, numero: "CTR-Z", tipo: "compra", granoId: soja2.id, campana: "25/26", toneladasPactadas: 100 })
    await agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 10 })
    const r = await agroService.listarContratos(E1, { estado: ["abierto", "parcial"] })
    expect(r.total).toBe(1)
    expect(r.contratos.every((c: any) => c.empresaId === E1)).toBe(true)
    expect((await agroService.listarSilos(E1)).map((s: any) => s.id)).toEqual([silo1.id])
  })
})

describe("Agro Fase 0 — stock de silo y contratos", () => {
  it("salida sin stock suficiente → 409 y el stock no cambia; salida sin silo → 400", async () => {
    silo1.stockActualTn = 5
    await esperarError(agroService.crearTicket(E1, ticket({ tipo: "salida", siloId: silo1.id })), 409, /Stock insuficiente/)
    expect(silo1.stockActualTn).toBe(5)
    await esperarError(agroService.crearTicket(E1, ticket({ tipo: "salida" })), 400, /silo/)
    expect(db.rows("agroTicketBalanza")).toHaveLength(0)
  })

  it("salida válida descuenta stock del silo", async () => {
    silo1.stockActualTn = 25
    await agroService.crearTicket(E1, ticket({ tipo: "salida", siloId: silo1.id }))
    expect(silo1.stockActualTn).toBeCloseTo(15)
  })

  it("entrada que supera la capacidad del silo → 409", async () => {
    silo1.stockActualTn = 45
    await esperarError(agroService.crearTicket(E1, ticket({ siloId: silo1.id })), 409, /capacidad/)
    expect(silo1.stockActualTn).toBe(45)
    await agroService.crearTicket(E1, ticket({ siloId: silo1.id, pesoBruto: 5_000 }))
    expect(silo1.stockActualTn).toBeCloseTo(50)
  })

  it("silo con otro grano → 409", async () => {
    const maiz = db.seed("agroGrano", { empresaId: E1, codigo: "MAI", nombre: "Maíz" })
    await esperarError(agroService.crearTicket(E1, ticket({ granoId: maiz.id, siloId: silo1.id })), 409, /otro grano/)
  })

  it("no se puede entregar más de lo pactado; el estado pasa a parcial y cerrado", async () => {
    const ctr = await agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, proveedorId: prov1.id, campana: "25/26", toneladasPactadas: 30 })
    const row = db.rows("agroContrato").find((c) => c.id === ctr.id)!
    await agroService.crearTicket(E1, ticket({ contratoId: ctr.id, pesoBruto: 25_000 }))
    expect(row.toneladasEntregadas).toBeCloseTo(25)
    expect(row.estado).toBe("parcial")
    await esperarError(agroService.crearTicket(E1, ticket({ contratoId: ctr.id })), 409, /supera lo pactado/)
    expect(row.toneladasEntregadas).toBeCloseTo(25)
    await agroService.crearTicket(E1, ticket({ contratoId: ctr.id, pesoBruto: 5_000 }))
    expect(row.estado).toBe("cerrado")
    await esperarError(agroService.crearTicket(E1, ticket({ contratoId: ctr.id, pesoBruto: 1_000 })), 409, /cerrado/)
  })

  it("contrato de compra no admite salidas (y de venta no admite entradas)", async () => {
    silo1.stockActualTn = 40
    const compra = await agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 30 })
    await esperarError(agroService.crearTicket(E1, ticket({ tipo: "salida", siloId: silo1.id, contratoId: compra.id })), 409, /sólo admite/)
    expect(silo1.stockActualTn).toBe(40) // rollback del descuento de stock
  })

  it("rollback: si el contrato rechaza la entrega se revierte el stock del silo y no hay ticket ni número", async () => {
    const ctr = await agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 10 })
    await esperarError(agroService.crearTicket(E1, ticket({ siloId: silo1.id, contratoId: ctr.id, pesoBruto: 20_000 })), 409)
    expect(silo1.stockActualTn).toBe(0) // el increment del silo se hizo y se deshizo
    expect(db.rows("agroTicketBalanza")).toHaveLength(0)
    expect(db.rows("parametroFiscal").find((p) => p.clave === "seq:agro_ticket")).toBeUndefined()
    const t = await agroService.crearTicket(E1, ticket({ siloId: silo1.id, contratoId: ctr.id }))
    expect(t.numero).toBe("000001") // sin huecos
  })

  it("salidas concurrentes nunca dejan stock negativo", async () => {
    silo1.stockActualTn = 30
    const res = await Promise.allSettled(
      Array.from({ length: 5 }, () => agroService.crearTicket(E1, ticket({ tipo: "salida", siloId: silo1.id }))),
    )
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(3)
    expect(res.filter((r) => r.status === "rejected")).toHaveLength(2)
    expect(silo1.stockActualTn).toBeCloseTo(0)
  })

  it("entregas concurrentes no superan lo pactado", async () => {
    const ctr = await agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 35 })
    const res = await Promise.allSettled(
      Array.from({ length: 6 }, () => agroService.crearTicket(E1, ticket({ contratoId: ctr.id }))),
    )
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(3)
    expect(db.rows("agroContrato").find((c) => c.id === ctr.id)!.toneladasEntregadas).toBeCloseTo(30)
  })

  it("liquidación: no se liquida más de lo pactado ni con proveedor distinto", async () => {
    const ctr = await agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, proveedorId: prov1.id, campana: "25/26", toneladasPactadas: 10 })
    const liq = await agroService.crearLiquidacion(E1, { contratoId: ctr.id, proveedorId: prov1.id, campana: "25/26", toneladasLiquidadas: 8, precioUnitario: 1000 })
    expect(liq.numero).toBe(`LIQ-${ANIO}-E${E1}-0001`)
    await esperarError(agroService.crearLiquidacion(E1, { contratoId: ctr.id, proveedorId: prov1.id, campana: "25/26", toneladasLiquidadas: 3, precioUnitario: 1000 }), 409, /pacta/)
    const prov1b = db.seed("proveedor", { empresaId: E1, nombre: "Otro productor", cuit: "20-3" })
    await esperarError(agroService.crearLiquidacion(E1, { contratoId: ctr.id, proveedorId: prov1b.id, campana: "25/26", toneladasLiquidadas: 1, precioUnitario: 1000 }), 409, /no coincide/)
  })
})

describe("Agro Fase 0 — numeración atómica por empresa", () => {
  it("control: el patrón viejo findFirst+1 repite números bajo concurrencia", async () => {
    const naive = () => db.client.$transaction(async (tx: any) => {
      const ultimo = await tx.agroTicketBalanza.findFirst({ where: { empresaId: E1 }, orderBy: { numero: "desc" } })
      const numero = String(Number(ultimo?.numero ?? "0") + 1).padStart(6, "0")
      return tx.agroTicketBalanza.create({ data: { empresaId: E1, numero, tipo: "entrada", granoId: soja1.id, pesoBruto: 1, tara: 0, pesoNeto: 1 } })
    })
    const res = await Promise.allSettled(Array.from({ length: 10 }, naive))
    // con unique (empresaId, numero) los repetidos explotan con P2002
    expect(res.filter((r) => r.status === "rejected").length).toBeGreaterThan(0)
  })

  it("25 tickets concurrentes → 25 números distintos y correlativos", async () => {
    const tickets = await Promise.all(Array.from({ length: 25 }, () => agroService.crearTicket(E1, ticket({}))))
    const numeros = tickets.map((t: any) => t.numero).sort()
    expect(new Set(numeros).size).toBe(25)
    expect(numeros[0]).toBe("000001")
    expect(numeros[24]).toBe("000025")
  })

  it("contratos concurrentes de dos empresas: sin repetidos ni colisión del @unique global", async () => {
    const res = await Promise.all([
      ...Array.from({ length: 10 }, () => agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 10 })),
      ...Array.from({ length: 10 }, () => agroService.crearContrato(E2, { tipo: "compra", granoId: soja2.id, campana: "25/26", toneladasPactadas: 10 })),
    ])
    const numeros = res.map((c: any) => c.numero)
    expect(new Set(numeros).size).toBe(20)
    const e1 = numeros.filter((n) => n.includes(`-E${E1}-`)).map((n) => parsearSecuenciaAgro(n, "CTR", ANIO)).sort((a, b) => a - b)
    expect(e1).toEqual(Array.from({ length: 10 }, (_, i) => i + 1))
  })

  it("continúa desde la numeración legacy existente (CTR-AAAA-NNNN)", async () => {
    db.seed("agroContrato", { empresaId: E1, numero: `CTR-${ANIO}-0007`, tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 1 })
    const c = await agroService.crearContrato(E1, { tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 10 })
    expect(c.numero).toBe(`CTR-${ANIO}-E${E1}-0008`)
  })

  it("secuencia genérica (asientos): concurrente sin repetidos y con piso en el máximo existente", async () => {
    db.seed("asientoContable", { empresaId: E1, numero: 40 })
    const emitir = () => db.client.$transaction(async (tx: any) => {
      const numero = await siguienteNumeroEmpresa(tx, {
        empresaId: E1,
        clave: "seq:asiento",
        maxActual: async () => (await tx.asientoContable.findFirst({ where: { empresaId: E1 }, orderBy: { numero: "desc" } }))?.numero ?? 0,
      })
      await tx.asientoContable.create({ data: { empresaId: E1, numero } })
      return numero
    })
    const numeros = await Promise.all(Array.from({ length: 20 }, emitir))
    expect(new Set(numeros).size).toBe(20)
    expect(Math.min(...numeros)).toBe(41)
    expect(Math.max(...numeros)).toBe(60)

    // otro servicio legacy emite el 75 por fuera de la secuencia → la secuencia salta
    db.seed("asientoContable", { empresaId: E1, numero: 75 })
    expect(await emitir()).toBe(76)
    // otra empresa arranca su propia secuencia
    const otra = await db.client.$transaction((tx: any) =>
      siguienteNumeroEmpresa(tx, { empresaId: E2, clave: "seq:asiento", maxActual: async () => 0 }))
    expect(otra).toBe(1)
  })
})
