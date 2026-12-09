/**
 * Agro Fase 0 — rutas /api/agro/* de granos: auth, zod .strict() y aislamiento
 * por empresa (recurso de otra empresa → 404).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest, NextResponse } from "next/server"

vi.mock("@/lib/prisma", async () => {
  const { fakeAgroDb } = await import("./helpers/fake-agro-db")
  return { prisma: fakeAgroDb.client, default: fakeAgroDb.client }
})

vi.mock("@/lib/monitoring/error-logger", () => ({ logError: vi.fn() }))

vi.mock("@/lib/auth/empresa-guard", () => ({
  /** El test indica la empresa autenticada con el header x-test-empresa (sin header → 401). */
  getAuthContext: vi.fn(async (req: NextRequest) => {
    const e = req.headers.get("x-test-empresa")
    if (!e) return { ok: false, response: NextResponse.json({ error: "No autorizado" }, { status: 401 }) }
    return { ok: true, auth: { userId: 1, email: "t@t", rol: "dueno", empresaId: Number(e) } }
  }),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

import { fakeAgroDb as db } from "./helpers/fake-agro-db"
import * as granosRoute from "@/app/api/agro/granos/route"
import * as silosRoute from "@/app/api/agro/silos/route"
import * as balanzaRoute from "@/app/api/agro/balanza/route"
import * as contratosRoute from "@/app/api/agro/contratos/route"
import * as liquidacionesRoute from "@/app/api/agro/liquidaciones/route"
import * as lotesRoute from "@/app/api/agro/lotes/route"
import * as pizarraRoute from "@/app/api/agro/pizarra/route"
import * as dashboardRoute from "@/app/api/agro/dashboard/route"
import * as productorRoute from "@/app/api/agro/productor/resumen/route"

const E1 = 1
const E2 = 2

function req(path: string, empresa: number | null, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (empresa) headers["x-test-empresa"] = String(empresa)
  return new NextRequest(`http://localhost${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

let soja1: any, soja2: any, silo2: any, prov2: any, ctr2: any

beforeEach(() => {
  db.reset()
  soja1 = db.seed("agroGrano", { empresaId: E1, codigo: "SOJ", nombre: "Soja" })
  soja2 = db.seed("agroGrano", { empresaId: E2, codigo: "SOJ", nombre: "Soja" })
  silo2 = db.seed("agroSilo", { empresaId: E2, nombre: "Silo E2", capacidadTn: 100, stockActualTn: 50, granoId: soja2.id })
  prov2 = db.seed("proveedor", { empresaId: E2, nombre: "Prod E2", cuit: "20-2" })
  ctr2 = db.seed("agroContrato", { empresaId: E2, numero: "CTR-E2", tipo: "compra", granoId: soja2.id, proveedorId: prov2.id, campana: "25/26", toneladasPactadas: 100 })
})

describe("rutas /api/agro (granos) — auth y validación", () => {
  it("sin sesión → 401 en GET y POST", async () => {
    expect((await granosRoute.GET(req("/api/agro/granos", null))).status).toBe(401)
    expect((await balanzaRoute.POST(req("/api/agro/balanza", null, {}))).status).toBe(401)
    expect((await dashboardRoute.GET(req("/api/agro/dashboard", null))).status).toBe(401)
  })

  it("zod .strict(): campos extra (p. ej. empresaId) → 400", async () => {
    const res = await balanzaRoute.POST(req("/api/agro/balanza", E1, { tipo: "entrada", granoId: soja1.id, pesoBruto: 1000, tara: 0, empresaId: E2 }))
    expect(res.status).toBe(400)
    const res2 = await contratosRoute.POST(req("/api/agro/contratos", E1, { tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 1, estado: "cerrado" }))
    expect(res2.status).toBe(400)
    expect(db.rows("agroTicketBalanza")).toHaveLength(0)
  })

  it("tara >= bruto → 400", async () => {
    const res = await balanzaRoute.POST(req("/api/agro/balanza", E1, { tipo: "entrada", granoId: soja1.id, pesoBruto: 1000, tara: 1000 }))
    expect(res.status).toBe(400)
  })
})

describe("rutas /api/agro (granos) — cross-tenant → 404", () => {
  it("balanza: grano / silo / contrato de otra empresa → 404", async () => {
    const base = { tipo: "entrada", pesoBruto: 10_000, tara: 0 }
    expect((await balanzaRoute.POST(req("/api/agro/balanza", E1, { ...base, granoId: soja2.id }))).status).toBe(404)
    expect((await balanzaRoute.POST(req("/api/agro/balanza", E1, { ...base, granoId: soja1.id, siloId: silo2.id }))).status).toBe(404)
    expect((await balanzaRoute.POST(req("/api/agro/balanza", E1, { ...base, granoId: soja1.id, contratoId: ctr2.id }))).status).toBe(404)
    expect(silo2.stockActualTn).toBe(50)
    expect(ctr2.toneladasEntregadas).toBe(0)
    expect(db.rows("agroTicketBalanza")).toHaveLength(0)
  })

  it("contratos / liquidaciones / silos / lotes / pizarra con IDs ajenos → 404", async () => {
    expect((await contratosRoute.POST(req("/api/agro/contratos", E1, { tipo: "compra", granoId: soja2.id, campana: "25/26", toneladasPactadas: 1 }))).status).toBe(404)
    expect((await contratosRoute.POST(req("/api/agro/contratos", E1, { tipo: "compra", granoId: soja1.id, proveedorId: prov2.id, campana: "25/26", toneladasPactadas: 1 }))).status).toBe(404)
    expect((await liquidacionesRoute.POST(req("/api/agro/liquidaciones", E1, { contratoId: ctr2.id, proveedorId: prov2.id, campana: "25/26", toneladasLiquidadas: 1, precioUnitario: 1 }))).status).toBe(404)
    expect((await silosRoute.POST(req("/api/agro/silos", E1, { nombre: "S", capacidadTn: 10, granoId: soja2.id }))).status).toBe(404)
    expect((await lotesRoute.POST(req("/api/agro/lotes", E1, { nombre: "L", superficieHa: 10, proveedorId: prov2.id }))).status).toBe(404)
    expect((await pizarraRoute.POST(req("/api/agro/pizarra", E1, { granoId: soja2.id, posicion: "disp", precio: 1, moneda: "ARS", fuente: "manual" }))).status).toBe(404)
    expect((await productorRoute.GET(req(`/api/agro/productor/resumen?proveedorId=${prov2.id}`, E1))).status).toBe(404)
    expect(db.rows("agroLiquidacion")).toHaveLength(0)
  })

  it("listados sólo con datos propios", async () => {
    const c = await contratosRoute.POST(req("/api/agro/contratos", E1, { tipo: "compra", granoId: soja1.id, campana: "25/26", toneladasPactadas: 5 }))
    expect(c.status).toBe(201)
    const lista = await (await contratosRoute.GET(req("/api/agro/contratos?estado=abierto,parcial&tipo=compra", E1))).json()
    expect(lista.total).toBe(1)
    expect(lista.contratos[0].empresaId).toBe(E1)
    const granos = await (await granosRoute.GET(req("/api/agro/granos", E1))).json()
    expect(granos.map((g: any) => g.id)).toEqual([soja1.id])
    const silos = await (await silosRoute.GET(req("/api/agro/silos", E1))).json()
    expect(silos).toHaveLength(0)
  })

  it("happy path E2 sobre sus propios recursos: ticket descuenta contrato y suma silo", async () => {
    const res = await balanzaRoute.POST(req("/api/agro/balanza", E2, { tipo: "entrada", granoId: soja2.id, siloId: silo2.id, contratoId: ctr2.id, proveedorId: prov2.id, pesoBruto: 30_000, tara: 10_000 }))
    expect(res.status).toBe(201)
    const t = await res.json()
    expect(t.numero).toBe("000001")
    expect(silo2.stockActualTn).toBeCloseTo(70)
    expect(ctr2.toneladasEntregadas).toBeCloseTo(20)
    const dash = await (await dashboardRoute.GET(req("/api/agro/dashboard", E2))).json()
    expect(dash.camionesHoy).toBe(1)
    const prod = await productorRoute.GET(req(`/api/agro/productor/resumen?proveedorId=${prov2.id}`, E2))
    expect(prod.status).toBe(200)
    expect((await prod.json()).resumen.saldoTn).toBeCloseTo(20)
  })

  it("capacidad excedida por API → 409", async () => {
    const res = await balanzaRoute.POST(req("/api/agro/balanza", E2, { tipo: "entrada", granoId: soja2.id, siloId: silo2.id, pesoBruto: 60_000, tara: 0 }))
    expect(res.status).toBe(409)
    expect(silo2.stockActualTn).toBe(50)
  })
})
