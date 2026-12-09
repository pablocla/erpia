/**
 * P0 — GET/POST /api/impresion/pdf: aislamiento multi-tenant.
 * Sesión de la empresa A intentando imprimir comprobantes de la empresa B.
 *
 * Prisma en memoria: las filas viven en `rows` con su empresaId (propio o por relación).
 * findUnique por id devuelve la fila sin importar la empresa (como Prisma real);
 * findFirst aplica el where completo (incluidas relaciones), así se ve si la ruta filtra.
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

type Row = Record<string, any>

const h = vi.hoisted(() => {
  const EMP_A = 10
  const EMP_B = 20
  const rows: Record<string, Row[]> = {
    // getAuthContext consulta la empresa en POST (trial); sin trial activo
    empresa: [
      { id: EMP_A, mpSubscriptionStatus: "authorized" },
      { id: EMP_B, mpSubscriptionStatus: "authorized" },
    ],
    factura: [
      { id: 101, empresaId: EMP_A, marca: "FAC-A" },
      { id: 201, empresaId: EMP_B, marca: "FAC-B" },
    ],
    notaCredito: [
      { id: 102, empresaId: EMP_A, marca: "NC-A" },
      { id: 202, empresaId: EMP_B, marca: "NC-B" },
    ],
    notaDebito: [
      { id: 103, empresaId: EMP_A, marca: "ND-A" },
      { id: 203, empresaId: EMP_B, marca: "ND-B" },
    ],
    remito: [
      { id: 104, empresaId: EMP_A, marca: "REM-A" },
      { id: 204, empresaId: EMP_B, marca: "REM-B" },
    ],
    presupuesto: [
      { id: 105, empresaId: EMP_A, marca: "PRES-A" },
      { id: 205, empresaId: EMP_B, marca: "PRES-B" },
    ],
    ordenCompra: [
      { id: 106, empresaId: EMP_A, marca: "OC-A" },
      { id: 206, empresaId: EMP_B, marca: "OC-B" },
    ],
    transferenciaDeposito: [
      { id: 107, empresaId: EMP_A, marca: "TRF-A" },
      { id: 207, empresaId: EMP_B, marca: "TRF-B" },
    ],
    recepcionCompra: [
      { id: 108, ordenCompra: { empresaId: EMP_A }, marca: "RECEPCION-A" },
      { id: 208, ordenCompra: { empresaId: EMP_B }, marca: "RECEPCION-B" },
    ],
    pedidoVenta: [
      { id: 109, empresaId: EMP_A, marca: "PED-A" },
      { id: 209, empresaId: EMP_B, marca: "PED-B" },
    ],
    recibo: [
      { id: 110, cliente: { empresaId: EMP_A }, marca: "REC-A" },
      { id: 210, cliente: { empresaId: EMP_B }, marca: "REC-B" },
    ],
    ordenPago: [
      { id: 111, proveedor: { empresaId: EMP_A }, marca: "OP-A" },
      { id: 211, proveedor: { empresaId: EMP_B }, marca: "OP-B" },
    ],
  }

  const matches = (row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true
      if (v && typeof v === "object" && !Array.isArray(v)) return row[k] ? matches(row[k], v) : false
      return row[k] === v
    })

  const model = (name: string) => ({
    findUnique: vi.fn(async ({ where }: Row) => rows[name].find((r) => r.id === where.id) ?? null),
    findFirst: vi.fn(async ({ where }: Row) => rows[name].find((r) => matches(r, where)) ?? null),
  })

  const prisma = Object.fromEntries(Object.keys(rows).map((m) => [m, model(m)]))

  const user = {
    current: { userId: 1, email: "a@test.com.ar", rol: "dueno", empresaId: EMP_A } as Row | null,
  }

  return { EMP_A, EMP_B, rows, prisma, user }
})

vi.mock("@/lib/prisma", () => ({ prisma: h.prisma, default: h.prisma }))
vi.mock("@/lib/auth/middleware", () => ({
  verificarToken: vi.fn(async () => h.user.current),
}))

// Generadores: devuelven la "marca" del comprobante pedido, sin importar la empresa (como el servicio real).
vi.mock("@/lib/printer/pdf-service", () => {
  const out = (model: string, id: number) => {
    const row = h.rows[model].find((r) => r.id === id)
    if (!row) throw new Error("no encontrado")
    return { html: `<html>${row.marca}</html>`, filename: `${row.marca}.pdf`, metadata: { tipo: model } }
  }
  return {
    pdfService: {
      generarFacturaPDF: vi.fn(async ({ facturaId }: { facturaId: number }) => out("factura", facturaId)),
      generarNCPDF: vi.fn(async (id: number) => out("notaCredito", id)),
      generarNDPDF: vi.fn(async (id: number) => out("notaDebito", id)),
      generarRemitoPDF: vi.fn(async (id: number) => out("remito", id)),
      generarPresupuestoPDF: vi.fn(async (id: number) => out("presupuesto", id)),
      generarOCPDF: vi.fn(async (id: number) => out("ordenCompra", id)),
      generarRemitoTransferenciaPDF: vi.fn(async (id: number) => out("transferenciaDeposito", id)),
      generarRemitoEntradaPDF: vi.fn(async (id: number) => out("recepcionCompra", id)),
      generarPedidoPDF: vi.fn(async (id: number) => out("pedidoVenta", id)),
      generarReciboPDF: vi.fn(async (id: number) => out("recibo", id)),
      generarOrdenPagoPDF: vi.fn(async (id: number) => out("ordenPago", id)),
      generarCertificadoRetencionReciboPDF: vi.fn(async (id: number) => out("recibo", id)),
      generarCertificadoRetencionOPPDF: vi.fn(async (id: number) => out("ordenPago", id)),
      generarEtiquetaProcesoPDF: vi.fn(async (d: Row) => ({ html: `<html>ETQ-${d.producto}</html>`, filename: "etq.pdf", metadata: {} })),
    },
  }
})

import { GET, POST } from "@/app/api/impresion/pdf/route"
import { pdfService } from "@/lib/printer/pdf-service"

const CASOS = [
  { tipo: "factura", gen: "generarFacturaPDF", idA: 101, idB: 201, marcaA: "FAC-A", marcaB: "FAC-B" },
  { tipo: "nc", gen: "generarNCPDF", idA: 102, idB: 202, marcaA: "NC-A", marcaB: "NC-B" },
  { tipo: "nd", gen: "generarNDPDF", idA: 103, idB: 203, marcaA: "ND-A", marcaB: "ND-B" },
  { tipo: "remito", gen: "generarRemitoPDF", idA: 104, idB: 204, marcaA: "REM-A", marcaB: "REM-B" },
  { tipo: "presupuesto", gen: "generarPresupuestoPDF", idA: 105, idB: 205, marcaA: "PRES-A", marcaB: "PRES-B" },
  { tipo: "oc", gen: "generarOCPDF", idA: 106, idB: 206, marcaA: "OC-A", marcaB: "OC-B" },
  { tipo: "remito-transferencia", gen: "generarRemitoTransferenciaPDF", idA: 107, idB: 207, marcaA: "TRF-A", marcaB: "TRF-B" },
  { tipo: "remito-entrada", gen: "generarRemitoEntradaPDF", idA: 108, idB: 208, marcaA: "RECEPCION-A", marcaB: "RECEPCION-B" },
  { tipo: "pedido", gen: "generarPedidoPDF", idA: 109, idB: 209, marcaA: "PED-A", marcaB: "PED-B" },
  { tipo: "recibo", gen: "generarReciboPDF", idA: 110, idB: 210, marcaA: "REC-A", marcaB: "REC-B" },
  { tipo: "orden-pago", gen: "generarOrdenPagoPDF", idA: 111, idB: 211, marcaA: "OP-A", marcaB: "OP-B" },
  { tipo: "certificado-retencion-recibo", gen: "generarCertificadoRetencionReciboPDF", idA: 110, idB: 210, marcaA: "REC-A", marcaB: "REC-B" },
  { tipo: "certificado-retencion-op", gen: "generarCertificadoRetencionOPPDF", idA: 111, idB: 211, marcaA: "OP-A", marcaB: "OP-B" },
] as const

const get = (tipo: string, id: number) =>
  GET(new NextRequest(`http://localhost/api/impresion/pdf?tipo=${tipo}&id=${id}`))
const post = (tipo: string, id: number) =>
  POST(
    new NextRequest("http://localhost/api/impresion/pdf", {
      method: "POST",
      body: JSON.stringify({ tipo, id }),
    }),
  )

beforeEach(() => {
  vi.clearAllMocks()
  h.user.current = { userId: 1, email: "a@test.com.ar", rol: "dueno", empresaId: h.EMP_A }
})

describe("P0 /api/impresion/pdf — auth", () => {
  it("GET sin sesión → 401 y no genera", async () => {
    h.user.current = null
    const res = await get("factura", 101)
    expect(res.status).toBe(401)
    expect(pdfService.generarFacturaPDF).not.toHaveBeenCalled()
  })

  it("POST sin sesión → 401 y no genera", async () => {
    h.user.current = null
    const res = await post("factura", 101)
    expect(res.status).toBe(401)
    expect(pdfService.generarFacturaPDF).not.toHaveBeenCalled()
  })
})

describe.each(CASOS)("P0 /api/impresion/pdf tipo=$tipo", (c) => {
  const gen = () => (pdfService as unknown as Record<string, ReturnType<typeof vi.fn>>)[c.gen]

  it("GET: empresa A pide el comprobante de la empresa B → 404 sin generar", async () => {
    const res = await get(c.tipo, c.idB)
    const body = await res.text()
    expect(res.status).toBe(404)
    expect(body).not.toContain(c.marcaB)
    expect(gen()).not.toHaveBeenCalled()
  })

  it("POST: empresa A pide el comprobante de la empresa B → 404 sin generar", async () => {
    const res = await post(c.tipo, c.idB)
    const body = await res.text()
    expect(res.status).toBe(404)
    expect(body).not.toContain(c.marcaB)
    expect(gen()).not.toHaveBeenCalled()
  })

  it("GET: empresa A pide un id inexistente → 404 sin generar", async () => {
    const res = await get(c.tipo, 999_999)
    expect(res.status).toBe(404)
    expect(gen()).not.toHaveBeenCalled()
  })

  it("GET camino feliz: empresa A pide su comprobante → 200 HTML", async () => {
    const res = await get(c.tipo, c.idA)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/html")
    expect(await res.text()).toContain(c.marcaA)
  })

  it("POST camino feliz: empresa A pide su comprobante → 200 JSON con HTML", async () => {
    const res = await post(c.tipo, c.idA)
    expect(res.status).toBe(200)
    expect((await res.json()).html).toContain(c.marcaA)
  })
})
