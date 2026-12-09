/**
 * G-01 (CLV-08) — Concesionarias: fotos, contrato de consignación y boleto en PDF.
 * Prisma y Storage en memoria: se prueba aislamiento entre dos empresas (404), camino feliz,
 * legajo incompleto y persistencia de ficha (motor/chasis/DNI/fotos).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

type Row = Record<string, any>

const h = vi.hoisted(() => {
  const state = {
    authEmpresaId: 10,
    authOk: true,
    seq: 100,
    vehiculos: [] as Row[],
    movimientos: [] as Row[],
    empresas: [] as Row[],
    cotizaciones: [] as Row[],
    storage: [] as string[],
    uploads: [] as Array<{ path: string; contentType?: string; size: number }>,
  }
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([k, v]) => (v === undefined ? true : row[k] === v))

  const prisma = {
    vehiculoConcesionaria: {
      findFirst: vi.fn(async ({ where }: Row) => state.vehiculos.find((r) => matches(r, where)) ?? null),
    },
    nicheMovimiento: {
      findMany: vi.fn(async ({ where }: Row) =>
        state.movimientos.filter((r) => matches(r, where)).sort((a, b) => b.createdAt - a.createdAt),
      ),
      create: vi.fn(async ({ data }: Row) => {
        const row = { id: ++state.seq, createdAt: new Date(), ...data }
        state.movimientos.push(row)
        return row
      }),
      update: vi.fn(async ({ where, data }: Row) => {
        const row = state.movimientos.find((r) => r.id === where.id)!
        return Object.assign(row, data)
      }),
    },
    empresa: {
      findUnique: vi.fn(async ({ where }: Row) => state.empresas.find((r) => r.id === where.id) ?? null),
    },
    cotizacionAutomatica: {
      findFirst: vi.fn(async ({ where }: Row) =>
        state.cotizaciones.filter((r) => r.monedaPar === where.monedaPar).sort((a, b) => b.fecha - a.fecha)[0] ?? null,
      ),
    },
  }

  const bucket = {
    list: vi.fn(async (prefix: string) => ({
      data: state.storage.filter((p) => p.startsWith(prefix)).map((p) => ({ name: p.split("/").pop() })),
      error: null,
    })),
    upload: vi.fn(async (path: string, bytes: Uint8Array, opts: Row) => {
      state.storage.push(path)
      state.uploads.push({ path, contentType: opts?.contentType, size: bytes.byteLength })
      return { error: null }
    }),
    getPublicUrl: vi.fn((path: string) => ({ data: { publicUrl: `https://storage.test/${path}` } })),
  }
  return { state, prisma, bucket }
})

vi.mock("@/lib/prisma", () => ({ prisma: h.prisma, default: h.prisma }))
vi.mock("@/lib/integrations/credentials", () => ({ obtenerCredencialesIntegracion: vi.fn(async () => null) }))
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ storage: { from: () => h.bucket } }),
}))
vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(async () =>
    h.state.authOk
      ? { ok: true, auth: { userId: 1, email: "u@test.com.ar", rol: "dueno", empresaId: h.state.authEmpresaId } }
      : { ok: false, response: new Response(JSON.stringify({ error: "No autorizado" }), { status: 401 }) },
  ),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

import { GET as pdfConsignacionGET } from "@/app/api/concesionaria/vehiculos/[id]/pdf-consignacion/route"
import { GET as pdfBoletoGET } from "@/app/api/concesionaria/vehiculos/[id]/pdf-boleto/route"
import { POST as fotosPOST } from "@/app/api/concesionaria/vehiculos/[id]/fotos/route"
import {
  CONCESIONARIA_SKU,
  ConcesionariaError,
  concesionariaService,
  normalizeFichaMeta,
} from "@/lib/concesionaria/concesionaria-service"
import {
  armarBoleto,
  armarContratoConsignacion,
  buildWhatsAppDocumentoUrl,
  legajoDetalle,
} from "@/lib/concesionaria/documentos-legales"
import { MAX_FOTOS_UNIDAD, MAX_FOTO_BYTES, detectarImagen } from "@/lib/concesionaria/fotos-config"

const EMP_A = 10
const EMP_B = 20
const VEH_A = 1 // unidad de A (consignación)
const VEH_A_PROPIA = 2 // unidad propia de A
const VEH_B = 3 // unidad de B

const LEGAJO_COMPLETO = {
  tiene08Firmado: true,
  tieneTitulo: true,
  tieneCedula: true,
  tieneInformeDominio: true,
  tieneVerificacionPolicial: true,
  tieneLibreDeudaMultas: true,
  tieneLibreDeudaPatentes: true,
  tieneVtv: true,
}

const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) })
const get = (url: string) => new NextRequest(`http://localhost${url}`)
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

function postFoto(id: number, bytes: Uint8Array, contentType = "image/jpeg") {
  return fotosPOST(
    new NextRequest(`http://localhost/api/concesionaria/vehiculos/${id}/fotos`, {
      method: "POST",
      headers: { "content-type": contentType },
      body: bytes as unknown as BodyInit,
    }),
    params(id),
  )
}

function seed() {
  const s = h.state
  s.authEmpresaId = EMP_A
  s.authOk = true
  s.storage = []
  s.uploads = []
  s.empresas = [
    { id: EMP_A, nombre: "Auto A", razonSocial: "Auto A S.A.", cuit: "30-11111111-1", direccion: "Av. Pellegrini 100", telefono: "341-111", condicionIva: "Responsable Inscripto" },
    { id: EMP_B, nombre: "Auto B", razonSocial: "Auto B S.R.L.", cuit: "30-22222222-2", direccion: "Calle B 200", telefono: "341-222", condicionIva: "Responsable Inscripto" },
  ]
  s.vehiculos = [
    { id: VEH_A, empresaId: EMP_A, patente: "AA111AA", marca: "Toyota", modelo: "Hilux", anio: 2020, kilometros: 45000, precioVenta: 30000000, consignacion: true },
    { id: VEH_A_PROPIA, empresaId: EMP_A, patente: "AA222AA", marca: "Fiat", modelo: "Cronos", anio: 2021, kilometros: 30000, precioVenta: 15000000, consignacion: false },
    { id: VEH_B, empresaId: EMP_B, patente: "BB333BB", marca: "Ford", modelo: "Ranger", anio: 2019, kilometros: 80000, precioVenta: 28000000, consignacion: true },
  ]
  s.movimientos = [
    {
      id: 1, empresaId: EMP_A, appSku: CONCESIONARIA_SKU, categoria: "ficha_vehiculo", createdAt: new Date(),
      metadata: {
        vehiculoId: VEH_A, motor: "MOT-A-123", chasis: "CHA-A-456", color: "Blanco", moneda: "ARS",
        consignanteNombre: "Juan Pérez", consignanteDni: "20-12345678-3", consignanteTelefono: "341-555-1234",
        comisionPct: 5, consignacionPlazoDias: 90, precioMinimo: 27000000, gastosACargo: "consignante",
        legajo: { ...LEGAJO_COMPLETO, estadoTransferencia: "pendiente" },
      },
    },
    {
      id: 2, empresaId: EMP_B, appSku: CONCESIONARIA_SKU, categoria: "ficha_vehiculo", createdAt: new Date(),
      metadata: { vehiculoId: VEH_B, motor: "SECRETO-B", consignanteNombre: "Cliente de B", legajo: LEGAJO_COMPLETO },
    },
  ]
  s.cotizaciones = []
}

function agregarVenta(empresaId: number, vehiculoId: number, extra: Row = {}, tipo: "venta" | "reserva" = "venta") {
  h.state.movimientos.push({
    id: ++h.state.seq, empresaId, appSku: CONCESIONARIA_SKU, categoria: "operacion_venta", createdAt: new Date(),
    monto: 28000000, estado: tipo === "venta" ? "cerrada" : "reserva",
    metadata: {
      vehiculoId, tipo, compradorNombre: "María Gómez", compradorDni: "27-30111222-4", compradorTelefono: "341-777-0000",
      moneda: "ARS", senaMonto: 1000000, ...extra,
    },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals() // @react-pdf necesita el fetch real (wasm de yoga)
  process.env.SUPABASE_URL = "https://supabase.test"
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key"
  delete process.env.SUPABASE_FOTOS_BUCKET
  seed()
})

describe("fotos-config", () => {
  it("detecta imágenes por firma binaria y rechaza el resto", () => {
    expect(detectarImagen(JPEG)?.mime).toBe("image/jpeg")
    expect(detectarImagen(PNG)?.mime).toBe("image/png")
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])
    expect(detectarImagen(webp)?.ext).toBe("webp")
    expect(detectarImagen(new TextEncoder().encode("GIF89a....."))).toBeNull()
    expect(detectarImagen(new TextEncoder().encode("<script>alert(1)</script>"))).toBeNull()
    expect(detectarImagen(new Uint8Array([]))).toBeNull()
  })
})

describe("ficha: persistencia de motor/chasis/DNI/fotos y campos de consignación", () => {
  it("persiste y devuelve los campos del wizard", async () => {
    const ficha = await concesionariaService.upsertFichaVehiculo(EMP_A, VEH_A_PROPIA, {
      motor: "M1", chasis: "C1", consignanteDni: "30111222", fotos: ["https://x/1.jpg"],
      consignacionPlazoDias: 60, precioMinimo: 14000000, gastosACargo: "agencia",
      legajo: { tiene08Firmado: true } as any,
    })
    expect(ficha).toMatchObject({
      motor: "M1", chasis: "C1", consignanteDni: "30111222", fotos: ["https://x/1.jpg"],
      consignacionPlazoDias: 60, precioMinimo: 14000000, gastosACargo: "agencia",
    })
    expect(ficha.legajo.tiene08Firmado).toBe(true)
    const guardado = h.state.movimientos.find(
      (m) => m.empresaId === EMP_A && m.categoria === "ficha_vehiculo" && m.metadata.vehiculoId === VEH_A_PROPIA,
    )
    expect(guardado?.metadata.motor).toBe("M1")
  })

  it(`limita las fotos a ${MAX_FOTOS_UNIDAD} y descarta valores inválidos`, () => {
    const muchas = Array.from({ length: 14 }, (_, i) => `https://x/${i}.jpg`)
    const n = normalizeFichaMeta(1, { fotos: [...muchas, "", null as any, 5 as any], gastosACargo: "otro" as any, precioMinimo: -3 })
    expect(n.fotos).toHaveLength(MAX_FOTOS_UNIDAD)
    expect(n.gastosACargo).toBeUndefined()
    expect(n.precioMinimo).toBeUndefined()
  })

  it("no deja editar la ficha de una unidad de otra empresa (404)", async () => {
    await expect(concesionariaService.upsertFichaVehiculo(EMP_A, VEH_B, { motor: "HACK" })).rejects.toMatchObject({
      status: 404,
      code: "VEHICULO_NO_ENCONTRADO",
    })
    expect(h.state.movimientos.find((m) => m.metadata?.motor === "HACK")).toBeUndefined()
    expect(ConcesionariaError).toBeDefined()
  })
})

describe("GET pdf-consignacion", () => {
  it("camino feliz: devuelve un PDF válido", async () => {
    const res = await pdfConsignacionGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-consignacion`), params(VEH_A))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/pdf")
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-")
    expect(buf.length).toBeGreaterThan(1024)
  })

  it("cross-tenant: la unidad de otra empresa da 404 y no genera PDF", async () => {
    const res = await pdfConsignacionGET(get(`/api/concesionaria/vehiculos/${VEH_B}/pdf-consignacion`), params(VEH_B))
    expect(res.status).toBe(404)
    expect(res.headers.get("content-type")).not.toBe("application/pdf")
    expect(JSON.stringify(await res.json())).not.toContain("SECRETO-B")
  })

  it("cross-tenant inverso: B tampoco ve la unidad de A", async () => {
    h.state.authEmpresaId = EMP_B
    const res = await pdfConsignacionGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-consignacion`), params(VEH_A))
    expect(res.status).toBe(404)
  })

  it("sin sesión responde 401", async () => {
    h.state.authOk = false
    const res = await pdfConsignacionGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-consignacion`), params(VEH_A))
    expect(res.status).toBe(401)
  })

  it("unidad propia (no consignación) responde 409", async () => {
    const res = await pdfConsignacionGET(
      get(`/api/concesionaria/vehiculos/${VEH_A_PROPIA}/pdf-consignacion`),
      params(VEH_A_PROPIA),
    )
    expect(res.status).toBe(409)
  })

  it("legajo incompleto: igual genera el PDF y el modelo marca lo que falta", async () => {
    const ficha = h.state.movimientos.find((m) => m.id === 1)!
    ficha.metadata.legajo = { ...LEGAJO_COMPLETO, tiene08Firmado: false, tieneVtv: false }
    ficha.metadata.motor = ""
    const res = await pdfConsignacionGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-consignacion`), params(VEH_A))
    expect(res.status).toBe(200)
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-")
    expect(buf.length).toBeGreaterThan(1024)

    const model = armarContratoConsignacion({
      agencia: { razonSocial: "Auto A S.A.", cuit: "30-11111111-1" },
      vehiculo: { patente: "AA111AA", marca: "Toyota", modelo: "Hilux", anio: 2020, kilometros: 45000, precioVenta: 30000000 },
      ficha: normalizeFichaMeta(VEH_A, ficha.metadata),
      emitidoEn: new Date("2026-12-09T12:00:00Z"),
    })
    expect(model.legajo.faltantes).toEqual(["Formulario 08 firmado", "VTV vigente"])
    expect(model.alertas).toContain("Legajo incompleto — faltan: Formulario 08 firmado, VTV vigente")
    expect(model.alertas).toContain("Falta el N° de motor")
  })

  it("el contrato usa comisión y precio mínimo reales, sin inventar el excedente", () => {
    const model = armarContratoConsignacion({
      agencia: { razonSocial: "Auto A S.A.", cuit: "30-11111111-1" },
      vehiculo: { patente: "AA111AA", marca: "Toyota", modelo: "Hilux", anio: 2020, kilometros: 45000, precioVenta: 30000000 },
      ficha: normalizeFichaMeta(VEH_A, h.state.movimientos[0].metadata),
      emitidoEn: new Date(),
    })
    const cond = Object.fromEntries(model.secciones.find((s) => s.titulo === "Condiciones")!.lineas.map((l) => [l.label, l.value]))
    expect(cond["Comisión de la agencia"]).toContain("5%")
    expect(cond["Plazo de consignación"]).toContain("90 días")
    expect(cond["Liquidación estimada al precio mínimo"]).toContain("1.350.000") // 5% de 27.000.000
    expect(model.alertas).toEqual([])
  })
})

describe("GET pdf-boleto", () => {
  it("camino feliz (ARS): PDF válido", async () => {
    agregarVenta(EMP_A, VEH_A)
    const res = await pdfBoletoGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-boleto`), params(VEH_A))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/pdf")
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-")
    expect(buf.length).toBeGreaterThan(1024)
  })

  it("cross-tenant: unidad de otra empresa ⇒ 404 aunque tenga venta", async () => {
    agregarVenta(EMP_B, VEH_B)
    const res = await pdfBoletoGET(get(`/api/concesionaria/vehiculos/${VEH_B}/pdf-boleto`), params(VEH_B))
    expect(res.status).toBe(404)
  })

  it("una venta de otra empresa sobre el mismo id de unidad no se usa (409 SIN_VENTA)", async () => {
    agregarVenta(EMP_B, VEH_A, { compradorNombre: "COMPRADOR DE B" })
    const res = await pdfBoletoGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-boleto`), params(VEH_A))
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe("SIN_VENTA")
  })

  it("sin venta registrada o solo con reserva ⇒ 409", async () => {
    let res = await pdfBoletoGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-boleto`), params(VEH_A))
    expect(res.status).toBe(409)
    agregarVenta(EMP_A, VEH_A, {}, "reserva")
    res = await pdfBoletoGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-boleto`), params(VEH_A))
    expect(res.status).toBe(409)
  })

  it("USD con cotización guardada: imprime TC y equivalente en pesos", async () => {
    agregarVenta(EMP_A, VEH_A, { moneda: "USD" })
    h.state.cotizaciones = [{ monedaPar: "USD_OFICIAL", venta: 1400, compra: 1380, fuente: "DOLARAPI", fecha: new Date("2026-12-09") }]
    const res = await pdfBoletoGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-boleto`), params(VEH_A))
    expect(res.status).toBe(200)
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-")
  })

  it("modelo del boleto USD: con TC lo muestra; sin TC lo deja a completar y avisa", () => {
    const base = {
      agencia: { razonSocial: "Auto A S.A.", cuit: "30-11111111-1" },
      vehiculo: { patente: "AA111AA", marca: "Toyota", modelo: "Hilux", anio: 2020, kilometros: 45000, precioVenta: 30000000 },
      ficha: normalizeFichaMeta(VEH_A, { ...h.state.movimientos[0].metadata, legajo: { ...LEGAJO_COMPLETO, tiene08Firmado: false } }),
      consignacion: true,
      operacion: {
        id: 9, tipo: "venta", compradorNombre: "María Gómez", compradorDni: "27-30111222-4", moneda: "USD" as const,
        precioCierre: 20000, senaMonto: 0, efectivoUsd: 0, efectivoArs: 0, transferenciaArs: 0, chequesArs: 0,
        financiadoArs: 0, cuotasCantidad: 0, montoCuota: 0, createdAt: new Date().toISOString(),
      },
      emitidoEn: new Date(),
    }
    const conTc = armarBoleto({ ...base, tipoCambio: { valor: 1400, fecha: "2026-12-09T00:00:00Z", fuente: "DOLARAPI" } })
    const lineasPrecio = conTc.secciones.at(-1)!.lineas
    expect(lineasPrecio.find((l) => l.label.startsWith("Tipo de cambio"))!.value).toContain("1.400")
    expect(lineasPrecio.find((l) => l.label.startsWith("Equivalente"))!.value).toContain("28.000.000")
    expect(conTc.alertas).toContain("Legajo incompleto — faltan: Formulario 08 firmado")

    const sinTc = armarBoleto({ ...base, tipoCambio: null })
    expect(sinTc.secciones.at(-1)!.lineas.find((l) => l.label === "Tipo de cambio")!.value).toBe("(completar)")
    expect(sinTc.alertas.some((a) => a.includes("sin tipo de cambio"))).toBe(true)
  })

  it("sin sesión responde 401", async () => {
    h.state.authOk = false
    const res = await pdfBoletoGET(get(`/api/concesionaria/vehiculos/${VEH_A}/pdf-boleto`), params(VEH_A))
    expect(res.status).toBe(401)
  })
})

describe("POST fotos", () => {
  it("camino feliz: sube a la carpeta de la empresa y devuelve la URL", async () => {
    const res = await postFoto(VEH_A, JPEG)
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.path).toMatch(new RegExp(`^concesionaria/${EMP_A}/${VEH_A}/[0-9a-f-]+\\.jpg$`))
    expect(body.url).toBe(`https://storage.test/${body.path}`)
    expect(h.state.uploads[0].contentType).toBe("image/jpeg")
  })

  it("cross-tenant: unidad de otra empresa ⇒ 404 y no sube nada", async () => {
    const res = await postFoto(VEH_B, JPEG)
    expect(res.status).toBe(404)
    expect(h.state.uploads).toHaveLength(0)
  })

  it("rechaza contenido que no es imagen aunque diga image/jpeg (415)", async () => {
    const res = await postFoto(VEH_A, new TextEncoder().encode("<html>no soy una foto</html>"), "image/jpeg")
    expect(res.status).toBe(415)
    expect(h.state.uploads).toHaveLength(0)
  })

  it("rechaza archivos de más de 4 MB (413) y vacíos (400)", async () => {
    const grande = new Uint8Array(MAX_FOTO_BYTES + 1)
    grande.set(JPEG)
    expect((await postFoto(VEH_A, grande)).status).toBe(413)
    expect((await postFoto(VEH_A, new Uint8Array(0))).status).toBe(400)
    expect(h.state.uploads).toHaveLength(0)
  })

  it(`máximo ${MAX_FOTOS_UNIDAD} fotos por unidad (409)`, async () => {
    h.state.storage = Array.from({ length: MAX_FOTOS_UNIDAD }, (_, i) => `concesionaria/${EMP_A}/${VEH_A}/f${i}.jpg`)
    const res = await postFoto(VEH_A, PNG, "image/png")
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe("LIMITE_FOTOS")
  })

  it("sin storage configurado responde 503 con mensaje claro", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    const res = await postFoto(VEH_A, JPEG)
    expect(res.status).toBe(503)
    expect((await res.json()).code).toBe("STORAGE_NO_CONFIGURADO")
  })

  it("sin sesión responde 401", async () => {
    h.state.authOk = false
    expect((await postFoto(VEH_A, JPEG)).status).toBe(401)
  })
})

describe("helpers", () => {
  it("legajoDetalle lista los 8 ítems y los faltantes", () => {
    const d = legajoDetalle({ tiene08Firmado: true, tieneVtv: true })
    expect(d.items).toHaveLength(8)
    expect(d.faltantes).toHaveLength(6)
    expect(legajoDetalle(null).faltantes).toHaveLength(8)
  })

  it("buildWhatsAppDocumentoUrl arma el link con el texto codificado", () => {
    const url = buildWhatsAppDocumentoUrl({ telefono: "+54 9 341-555-1234", texto: "Hola Juan!" })
    expect(url).toBe("https://wa.me/5493415551234?text=Hola%20Juan!")
    expect(buildWhatsAppDocumentoUrl({ telefono: null, texto: "x" }).startsWith("https://wa.me/?text=")).toBe(true)
  })
})
