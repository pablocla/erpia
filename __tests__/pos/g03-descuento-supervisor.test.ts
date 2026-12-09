/**
 * G-03 (CLV-06 fase 2) — Tope de descuento enforzado en el servidor, PIN de supervisor, auditoría.
 * Prisma en memoria con DOS empresas para probar aislamiento (PIN de un supervisor de otra empresa no sirve).
 */
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import bcrypt from "bcryptjs"

type Row = Record<string, any>

const h = vi.hoisted(() => {
  const state = {
    user: { userId: 1, email: "caja@a.com", rol: "cajero", empresaId: 10 } as Row,
    seq: 1000,
    usuarios: [] as Row[],
    parametros: [] as Row[],
    logs: [] as Row[],
    transaccionesVenta: 0,
  }
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true
      if (v && typeof v === "object" && !(v instanceof Date)) {
        if (Array.isArray((v as Row).in)) return (v as Row).in.includes(row[k])
        if ((v as Row).gte instanceof Date) return row[k] >= (v as Row).gte
      }
      return row[k] === v
    })

  const prisma: Row = {
    parametroFiscal: {
      findFirst: vi.fn(async ({ where }: Row) => state.parametros.find((r) => matches(r, where)) ?? null),
      findMany: vi.fn(async ({ where }: Row) => state.parametros.filter((r) => matches(r, where))),
      create: vi.fn(async ({ data }: Row) => {
        const row = { id: ++state.seq, activo: true, ...data }
        state.parametros.push(row)
        return row
      }),
      update: vi.fn(async ({ where, data }: Row) => {
        const row = state.parametros.find((r) => r.id === where.id)!
        return Object.assign(row, data)
      }),
    },
    usuario: {
      findMany: vi.fn(async ({ where }: Row) => state.usuarios.filter((r) => matches(r, where))),
    },
    logActividad: {
      create: vi.fn(async ({ data }: Row) => {
        const row = { id: ++state.seq, createdAt: new Date(), ...data }
        state.logs.push(row)
        return row
      }),
      count: vi.fn(async ({ where }: Row) => state.logs.filter((r) => matches(r, where)).length),
    },
    caja: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    movimientoCaja: { create: vi.fn() },
    $transaction: vi.fn(async (cb: unknown) => {
      if (typeof cb === "function") {
        state.transaccionesVenta++
        return { id: 777, tipo: "TK", numero: 1, puntoVenta: 1, total: 90, estado: "ticket" }
      }
      return []
    }),
    factura: { findUnique: vi.fn(async () => ({ modalidadAuth: null, tipoCbte: 6, estado: "ticket" })) },
  }
  return { state, prisma, matches }
})

vi.mock("@/lib/prisma", () => ({ prisma: h.prisma, default: h.prisma }))
vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(async () => ({ ok: true, auth: { ...h.state.user } })),
  withAuthAndTenant: (fn: (req: NextRequest, auth: Row) => Promise<Response>) => (req: NextRequest) =>
    fn(req, { ...h.state.user }),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))
vi.mock("@/lib/afip/solicitar-cae-factura", () => ({ solicitarCaeFactura: vi.fn() }))
vi.mock("@/lib/events/emit-domain-event", () => ({ emitFacturaEmitidaLegacy: vi.fn() }))
vi.mock("@/lib/precios/resolver-precios-lineas", () => ({
  resolverPreciosLineas: vi.fn(async (lineas: Row[]) => lineas.map((l) => ({ ...l, precioUnitario: l.precioUnitario ?? 100 }))),
}))
vi.mock("@/lib/pos/pos-afip-status", () => ({ obtenerEstadoAfipPos: vi.fn() }))
vi.mock("@/lib/pos/pos-tipo-factura", () => ({ letraDesdeTipoCbte: () => "B", resolverTipoCbtePos: vi.fn(async () => 6) }))
vi.mock("@/lib/fiado/fiado-service", () => ({
  validarFiadoPos: vi.fn(),
  incrementarDeudaCliente: vi.fn(),
  enviarNotificacionFiado: vi.fn(),
}))
vi.mock("@/lib/platform/entitlements", () => ({ canUseSku: vi.fn(async () => ({ ok: false })) }))
vi.mock("@/lib/auth/tenant-validate", () => ({
  assertClienteEmpresa: vi.fn(async () => ({ condicionIva: "Consumidor Final", esGranEmpresa: false, cuit: null, dni: null })),
}))
vi.mock("@/lib/pos/pos-catalogo-grupos", () => ({ descontarStockCombo: vi.fn() }))
vi.mock("@/lib/almacen-rosario/stock-cero-service", () => ({ registrarVentaStockCero: vi.fn() }))
vi.mock("@/lib/almacen-rosario/vale-dinero-service", () => ({ buscarValeActivo: vi.fn(), aplicarCobroVale: vi.fn() }))
vi.mock("@/lib/caja/caja-seleccion", () => ({ resolverCajaVenta: vi.fn(async () => ({ ok: true, cajaId: 5 })) }))
vi.mock("@/lib/fiscal/afip-off-guard", () => ({ afipDeshabilitadoParaEmpresa: vi.fn(async () => ({ off: false })) }))
vi.mock("@/lib/pos/anular-venta-pos", () => ({
  anularVentaPos: vi.fn(async () => ({ notaCreditoId: 9, facturaId: 42, numeroNC: "NC-1", total: 1500 })),
  listarVentasPosHoy: vi.fn(async () => []),
}))
vi.mock("@/lib/pos/devolucion-venta-pos", () => ({
  devolucionParcialPos: vi.fn(async () => ({ notaCreditoId: 10, facturaId: 42, numeroNC: "NC-2", total: 300 })),
  obtenerFacturaDevolucion: vi.fn(),
}))
vi.mock("@/lib/pos/fiscal-service", () => ({
  obtenerOCrearJornada: vi.fn(async () => ({ id: 3, estado: "abierta", numeroZ: 8, fecha: new Date() })),
  computarSnapshot: vi.fn(async () => ({
    totalVentas: 5000,
    iva: { totalNeto: 4000, iva21: 840, iva105: 0, iva27: 0, netoExento: 0, netoNoGravado: 0 },
    pagos: { efectivo: 5000, tarjeta: 0, transferencia: 0, qr: 0, cheque: 0, ctaCte: 0 },
    cantidadFacturas: 0,
    cantidadTickets: 4,
    primerNumFactura: 1,
    ultimoNumFactura: 4,
    topProductos: [],
    ventasPorHora: [],
    ventasPorTipo: [],
  })),
}))

import { POST as ventaPOST } from "@/app/api/pos/venta/route"
import { POST as syncPOST } from "@/app/api/pos/sync/route"
import { POST as anularPOST } from "@/app/api/pos/anular-venta/route"
import { POST as devolucionPOST } from "@/app/api/pos/devolucion/route"
import { POST as cierreZPOST } from "@/app/api/pos/cierre-z/route"
import { POST as movimientoPOST } from "@/app/api/caja/movimientos/route"
import { GET as pinGET, PUT as pinPUT } from "@/app/api/pos/supervisor-pin/route"
import { GET as configGET, PUT as configPUT } from "@/app/api/pos/descuento-config/route"
import {
  MAX_INTENTOS_PIN,
  descuentoEfectivoMaximo,
  guardarPinSupervisor,
  pinEsDebil,
  resolverTopeDescuento,
  topeBasePorRol,
} from "@/lib/pos/descuento-supervisor"

const EMP_A = 10
const EMP_B = 20
const CAJERO = { userId: 1, email: "caja@a.com", rol: "cajero", empresaId: EMP_A }
const GERENTE_A = { userId: 2, email: "ger@a.com", rol: "gerente", empresaId: EMP_A }
const DUENO_A = { userId: 3, email: "dueno@a.com", rol: "dueno", empresaId: EMP_A }
const DUENO_B = { userId: 9, email: "dueno@b.com", rol: "dueno", empresaId: EMP_B }

function post(url: string, body: unknown) {
  return new NextRequest(`http://localhost${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.5" },
    body: JSON.stringify(body),
  })
}
function put(url: string, body: unknown) {
  return new NextRequest(`http://localhost${url}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

const ventaBody = (descuento: number, extra: Row = {}) => ({
  tipoFactura: "ticket",
  clienteId: 1,
  lineas: [{ descripcion: "Producto", cantidad: 1, precioUnitario: 100, descuento }],
  pagos: [{ medio: "efectivo", monto: 100 }],
  usarListaPrecios: false,
  ...extra,
})

const venta = (body: unknown) => ventaPOST(post("/api/pos/venta", body))
const logsDe = (accion: string) => h.state.logs.filter((l) => l.accion === accion)

beforeEach(async () => {
  vi.clearAllMocks()
  const s = h.state
  s.user = { ...CAJERO }
  s.parametros = []
  s.logs = []
  s.transaccionesVenta = 0
  s.usuarios = [
    { id: 1, empresaId: EMP_A, nombre: "Cajero A", rol: "cajero", activo: true },
    { id: 2, empresaId: EMP_A, nombre: "Gerente A", rol: "gerente", activo: true },
    { id: 3, empresaId: EMP_A, nombre: "Dueño A", rol: "dueno", activo: true },
    { id: 4, empresaId: EMP_A, nombre: "Cajero 2 A", rol: "cajero", activo: true },
    { id: 9, empresaId: EMP_B, nombre: "Dueño B", rol: "dueno", activo: true },
  ]
  // PINs: dueño A 4821, gerente A 7391, dueño B 5566 (empresa ajena), cajero 2 de A 2468 (no es supervisor)
  await guardarPinSupervisor(EMP_A, 3, "4821")
  await guardarPinSupervisor(EMP_A, 2, "7391")
  await guardarPinSupervisor(EMP_B, 9, "5566")
  await guardarPinSupervisor(EMP_A, 4, "2468")
  h.state.logs = []
})

describe("topes de descuento", () => {
  it("usa los límites de roles.ts y cae a cajero con roles legacy", () => {
    expect(topeBasePorRol("cajero").maxPct).toBe(10)
    expect(topeBasePorRol("gerente").maxPct).toBe(20)
    expect(topeBasePorRol("dueno").maxPct).toBe(100)
    expect(topeBasePorRol("administrador").maxPct).toBe(100) // alias legacy → dueno
    expect(topeBasePorRol("vendedor_ruta").maxPct).toBe(15) // límite de ventas
    expect(topeBasePorRol("mozo").maxPct).toBe(0) // sin dar_descuentos
    expect(topeBasePorRol("vendedor")).toMatchObject({ maxPct: 10, rolEvaluado: "cajero" }) // legacy
  })

  it("el override de la empresa pisa el default del rol", async () => {
    h.state.parametros.push({ id: 1, empresaId: EMP_A, clave: "descuento_max_pct:cajero", valor: 25, activo: true })
    expect(await resolverTopeDescuento(EMP_A, "cajero")).toMatchObject({ maxPct: 25, fuente: "empresa" })
    expect(await resolverTopeDescuento(EMP_B, "cajero")).toMatchObject({ maxPct: 10, fuente: "rol" })
  })

  it("descuento efectivo = línea + global (misma suma que el cálculo de totales)", () => {
    expect(descuentoEfectivoMaximo([{ descuento: 5 }, { descuento: 12 }], 3)).toBe(15)
    expect(descuentoEfectivoMaximo([{}], 0)).toBe(0)
  })

  it("rechaza PINs débiles", () => {
    for (const p of ["0000", "1111", "1234", "4321", "123456"]) expect(pinEsDebil(p)).toBe(true)
    expect(pinEsDebil("4821")).toBe(false)
  })
})

describe("POST /api/pos/venta — descuento (server)", () => {
  it("cajero con 30% SIN PIN → 403 y no crea la venta", async () => {
    const res = await venta(ventaBody(30))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body).toMatchObject({ codigo: "DESCUENTO_REQUIERE_SUPERVISOR", descuentoMaxPct: 10, descuentoSolicitadoPct: 30 })
    expect(h.state.transaccionesVenta).toBe(0)
    expect(logsDe("descuento_override")).toHaveLength(0)
  })

  it("el descuento global también cuenta (5% línea + 20% global = 25% → 403)", async () => {
    const res = await venta(ventaBody(5, { descuentoGlobal: 20 }))
    expect(res.status).toBe(403)
  })

  it("dentro del tope (10%) pasa sin PIN y sin log de override", async () => {
    const res = await venta(ventaBody(10))
    expect(res.status).toBe(201)
    expect(h.state.transaccionesVenta).toBe(1)
    expect(logsDe("descuento_override")).toHaveLength(0)
  })

  it("camino feliz: cajero 30% con PIN del dueño de la misma empresa → 201 y fila en logActividad", async () => {
    const res = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "4821", motivo: "Cliente mayorista" } }))
    expect(res.status).toBe(201)
    expect(h.state.transaccionesVenta).toBe(1)

    const [log] = logsDe("descuento_override")
    expect(log).toBeDefined()
    expect(log.modulo).toBe("pos")
    expect(log.entidad).toBe("Factura")
    expect(log.entidadId).toBe(777)
    expect(log.usuarioId).toBe(1) // quien pidió
    expect(log.ip).toBe("10.0.0.5")
    const d = JSON.parse(log.detalle)
    expect(d).toMatchObject({
      empresaId: EMP_A,
      rol: "cajero",
      descuentoPct: 30,
      motivo: "Cliente mayorista",
      monto: 70,
      solicitante: { id: 1, rol: "cajero" },
      autorizo: { id: 3, rol: "dueno", nombre: "Dueño A" }, // quien autorizó
      topeSolicitantePct: 10,
    })
    expect(log.detalle).not.toContain("4821") // el PIN nunca se loguea
  })

  it("PIN de gerente de la misma empresa sirve hasta su propio tope (15% → 201)", async () => {
    const res = await venta(ventaBody(15, { autorizacionSupervisor: { pin: "7391", motivo: "Producto dañado" } }))
    expect(res.status).toBe(201)
    expect(JSON.parse(logsDe("descuento_override")[0].detalle).autorizo).toMatchObject({ id: 2, rol: "gerente" })
  })

  it("el gerente NO puede autorizar más que su tope (30% con PIN de gerente → 403)", async () => {
    const res = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "7391", motivo: "Prueba tope" } }))
    expect(res.status).toBe(403)
    expect((await res.json()).codigo).toBe("SUPERVISOR_SIN_TOPE_SUFICIENTE")
    expect(h.state.transaccionesVenta).toBe(0)
  })

  it("el PIN de un supervisor de OTRA empresa no sirve (403) y no se loguea override", async () => {
    const res = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "5566", motivo: "Intento ajeno" } }))
    expect(res.status).toBe(403)
    expect((await res.json()).codigo).toBe("PIN_SUPERVISOR_INVALIDO")
    expect(h.state.transaccionesVenta).toBe(0)
    expect(logsDe("descuento_override")).toHaveLength(0)
    expect(logsDe("pin_supervisor_fallido")).toHaveLength(1)
  })

  it("el PIN de alguien que no es supervisor (cajero) no sirve", async () => {
    const res = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "2468", motivo: "Intento cajero" } }))
    expect(res.status).toBe(403)
    expect((await res.json()).codigo).toBe("PIN_SUPERVISOR_INVALIDO")
  })

  it("un supervisor no puede autorizarse a sí mismo", async () => {
    h.state.user = { ...GERENTE_A }
    const res = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "7391", motivo: "Me lo doy yo" } }))
    expect(res.status).toBe(403)
    expect((await res.json()).codigo).toBe("AUTORIZACION_PROPIA")
    // pero con el PIN del dueño sí
    const ok = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "4821", motivo: "Autoriza el dueño" } }))
    expect(ok.status).toBe(201)
  })

  it("exige motivo cuando hay override (400)", async () => {
    const res = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "4821" } }))
    expect(res.status).toBe(400)
    expect((await res.json()).codigo).toBe("MOTIVO_REQUERIDO")
    expect(h.state.transaccionesVenta).toBe(0)
  })

  it(`bloqueo: tras ${MAX_INTENTOS_PIN} PINs incorrectos responde 429 aunque el PIN correcto llegue después`, async () => {
    for (let i = 0; i < MAX_INTENTOS_PIN; i++) {
      const r = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "9999", motivo: "Adivinando" } }))
      expect(r.status).toBe(403)
    }
    const bloqueado = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "4821", motivo: "Ahora sí" } }))
    expect(bloqueado.status).toBe(429)
    expect(bloqueado.headers.get("retry-after")).toBe("900")
    expect(h.state.transaccionesVenta).toBe(0)
  })

  it("el bloqueo es por usuario solicitante: otro cajero no queda bloqueado", async () => {
    for (let i = 0; i < MAX_INTENTOS_PIN; i++) {
      await venta(ventaBody(30, { autorizacionSupervisor: { pin: "9999", motivo: "Adivinando" } }))
    }
    h.state.user = { userId: 4, email: "c2@a.com", rol: "cajero", empresaId: EMP_A }
    const res = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "4821", motivo: "Otro cajero" } }))
    expect(res.status).toBe(201)
  })

  it("descuento total > 100% → 400", async () => {
    h.state.user = { ...DUENO_A }
    const res = await venta(ventaBody(60, { descuentoGlobal: 60 }))
    expect(res.status).toBe(400)
    expect((await res.json()).codigo).toBe("DESCUENTO_INVALIDO")
  })

  it("el dueño (sin tope) vende con 50% sin PIN", async () => {
    h.state.user = { ...DUENO_A }
    const res = await venta(ventaBody(50))
    expect(res.status).toBe(201)
  })

  it("el override de empresa sube el tope del cajero a 25% (sin PIN)", async () => {
    h.state.parametros.push({ id: 5000, empresaId: EMP_A, clave: "descuento_max_pct:cajero", valor: 25, activo: true })
    expect((await venta(ventaBody(25))).status).toBe(201)
    expect((await venta(ventaBody(26))).status).toBe(403)
  })
})

describe("POST /api/pos/sync — ventas offline respetan el tope", () => {
  const pedido = (descuento: number) => ({
    idLocal: `L-${descuento}`,
    tipoFactura: "ticket",
    lineas: [{ descripcion: "X", cantidad: 1, precioUnitario: 100, descuento }],
  })
  const sync = (pedidos: unknown[]) => syncPOST(post("/api/pos/sync", { pedidosOffline: pedidos }))

  it("un pedido offline con 30% de cajero NO se sincroniza (queda en la cola) y no crea la venta", async () => {
    h.prisma.caja.findFirst.mockResolvedValue({ id: 5 })
    h.prisma.cliente = { findFirst: vi.fn(async () => ({ id: 1 })) }
    const res = await sync([pedido(30)])
    const body = await res.json()
    expect(body.resultados[0]).toMatchObject({ idLocal: "L-30", success: false })
    expect(body.resultados[0].error).toContain("supera tu tope")
    expect(h.state.transaccionesVenta).toBe(0)
  })

  it("un pedido offline dentro del tope sigue el camino normal (llega a la transacción)", async () => {
    h.prisma.caja.findFirst.mockResolvedValue({ id: 5 })
    h.prisma.cliente = { findFirst: vi.fn(async () => ({ id: 1 })) }
    await sync([pedido(8)])
    expect(h.state.transaccionesVenta).toBe(1)
  })
})

describe("PIN de supervisor: alta y almacenamiento", () => {
  it("se guarda hasheado (bcrypt), nunca en claro", () => {
    const row = h.state.parametros.find((p) => p.clave === "pin_supervisor:3")!
    expect(row.descripcion).not.toBe("4821")
    expect(row.descripcion).toMatch(/^\$2[aby]\$/)
    expect(bcrypt.compareSync("4821", row.descripcion)).toBe(true)
    expect(row.empresaId).toBe(EMP_A)
  })

  it("PUT: solo dueño/gerente; cajero → 403", async () => {
    const res = await pinPUT(put("/api/pos/supervisor-pin", { pin: "6402" }))
    expect(res.status).toBe(403)
    expect(h.state.parametros.find((p) => p.clave === "pin_supervisor:1")).toBeUndefined()
  })

  it("PUT: el gerente define su PIN (hash + log sin PIN) y GET nunca lo devuelve", async () => {
    h.state.user = { ...GERENTE_A }
    const res = await pinPUT(put("/api/pos/supervisor-pin", { pin: "6402" }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(JSON.stringify(body)).not.toContain("6402")
    const row = h.state.parametros.find((p) => p.clave === "pin_supervisor:2")!
    expect(bcrypt.compareSync("6402", row.descripcion)).toBe(true)
    const [log] = logsDe("pin_supervisor_definido")
    expect(log.usuarioId).toBe(2)
    expect(log.detalle).not.toContain("6402")

    const get = await pinGET(new NextRequest("http://localhost/api/pos/supervisor-pin"))
    const gb = await get.json()
    expect(gb).toEqual({ configurado: true })
    expect(JSON.stringify(gb)).not.toMatch(/\$2|hash|6402/)
  })

  it("PUT: formato inválido y PIN débil → 400", async () => {
    h.state.user = { ...GERENTE_A }
    expect((await pinPUT(put("/api/pos/supervisor-pin", { pin: "12" }))).status).toBe(400)
    expect((await pinPUT(put("/api/pos/supervisor-pin", { pin: "abcd" }))).status).toBe(400)
    const debil = await pinPUT(put("/api/pos/supervisor-pin", { pin: "1111" }))
    expect(debil.status).toBe(400)
    expect((await debil.json()).codigo).toBe("PIN_DEBIL")
  })

  it("el PIN definido por el dueño de la empresa B no autoriza en la empresa A (aislamiento por empresa)", async () => {
    h.state.user = { ...DUENO_B }
    await pinPUT(put("/api/pos/supervisor-pin", { pin: "3157" }))
    h.state.user = { ...CAJERO }
    const res = await venta(ventaBody(30, { autorizacionSupervisor: { pin: "3157", motivo: "Cruce de empresas" } }))
    expect(res.status).toBe(403)
  })
})

describe("/api/pos/descuento-config", () => {
  it("PUT: el gerente no puede (403); el dueño sí y el nuevo tope rige", async () => {
    h.state.user = { ...GERENTE_A }
    expect((await configPUT(put("/api/pos/descuento-config", { rol: "cajero", descuentoMaxPct: 40 }))).status).toBe(403)

    h.state.user = { ...DUENO_A }
    const ok = await configPUT(put("/api/pos/descuento-config", { rol: "cajero", descuentoMaxPct: 5 }))
    expect(ok.status).toBe(200)
    expect(logsDe("descuento_tope_config")).toHaveLength(1)

    h.state.user = { ...CAJERO }
    expect((await venta(ventaBody(8))).status).toBe(403) // ahora el tope es 5
    expect((await venta(ventaBody(5))).status).toBe(201)

    const get = await configGET(new NextRequest("http://localhost/api/pos/descuento-config"))
    const { topes } = await get.json()
    expect(topes.find((t: Row) => t.rol === "cajero")).toMatchObject({ descuentoMaxPct: 5, fuente: "empresa" })
  })

  it("el tope de la empresa A no afecta a la B", async () => {
    h.state.user = { ...DUENO_A }
    await configPUT(put("/api/pos/descuento-config", { rol: "cajero", descuentoMaxPct: 5 }))
    h.state.user = { userId: 77, email: "c@b.com", rol: "cajero", empresaId: EMP_B }
    expect((await venta(ventaBody(10))).status).toBe(201)
  })

  it("valida rango y no permite configurar al dueño", async () => {
    h.state.user = { ...DUENO_A }
    expect((await configPUT(put("/api/pos/descuento-config", { rol: "cajero", descuentoMaxPct: 150 }))).status).toBe(400)
    expect((await configPUT(put("/api/pos/descuento-config", { rol: "dueno", descuentoMaxPct: 5 }))).status).toBe(400)
  })
})

describe("auditoría en logs_actividad (anulación, devolución, cierre Z, movimiento de caja)", () => {
  it("anular-venta registra usuario, rol, monto y motivo", async () => {
    h.state.user = { ...GERENTE_A }
    const res = await anularPOST(post("/api/pos/anular-venta", { facturaId: 42, motivo: "Error de carga" }))
    expect(res.status).toBe(200)
    const [log] = logsDe("anular_venta")
    expect(log).toMatchObject({ modulo: "ventas", entidad: "Factura", entidadId: 42, usuarioId: 2 })
    expect(JSON.parse(log.detalle)).toMatchObject({ empresaId: EMP_A, rol: "gerente", monto: 1500, motivo: "Error de carga" })
  })

  it("devolución registra usuario, monto y motivo", async () => {
    h.state.user = { ...GERENTE_A }
    const res = await devolucionPOST(
      post("/api/pos/devolucion", { facturaId: 42, lineas: [{ lineaFacturaId: 1, cantidad: 1 }], motivo: "Producto fallado" }),
    )
    expect(res.status).toBe(200)
    const [log] = logsDe("devolucion")
    expect(log).toMatchObject({ modulo: "ventas", entidadId: 42, usuarioId: 2 })
    expect(JSON.parse(log.detalle)).toMatchObject({ monto: 300, motivo: "Producto fallado", rol: "gerente" })
  })

  it("cierre Z registra usuario, rol y monto total", async () => {
    h.state.user = { ...DUENO_A }
    h.prisma.caja.findFirst.mockResolvedValue({ id: 5, estado: "cerrada", movimientos: [] })
    h.prisma.$transaction.mockResolvedValueOnce({ id: 3, numeroZ: 8, fecha: new Date(), totalVentas: 5000, cantidadFacturas: 0 })
    const res = await cierreZPOST(post("/api/pos/cierre-z", { confirmar: true, observaciones: "Cierre normal" }))
    expect(res.status).toBe(200)
    const [log] = logsDe("cierre_z")
    expect(log).toMatchObject({ modulo: "caja", entidad: "JornadaFiscal", entidadId: 3, usuarioId: 3 })
    expect(JSON.parse(log.detalle)).toMatchObject({ monto: 5000, rol: "dueno", motivo: "Cierre normal", numeroZ: 8 })
  })

  it("movimiento de caja registra usuario, monto y concepto", async () => {
    h.state.user = { ...DUENO_A }
    h.prisma.caja.findUnique.mockResolvedValue({ id: 5, estado: "abierta", empresaId: EMP_A })
    h.prisma.movimientoCaja.create.mockResolvedValue({ id: 321 })
    const res = await movimientoPOST(
      post("/api/caja/movimientos", { cajaId: 5, tipo: "egreso", concepto: "Pago proveedor flete", monto: 2500 }),
    )
    expect(res.status).toBe(201)
    const [log] = logsDe("movimiento_caja_egreso")
    expect(log).toMatchObject({ modulo: "caja", entidad: "MovimientoCaja", entidadId: 321, usuarioId: 3 })
    expect(JSON.parse(log.detalle)).toMatchObject({ monto: 2500, motivo: "Pago proveedor flete", rol: "dueno" })
  })

  it("si el log falla, la operación igual responde OK (no rompe caja)", async () => {
    h.state.user = { ...GERENTE_A }
    h.prisma.logActividad.create.mockRejectedValueOnce(new Error("db caída"))
    const res = await anularPOST(post("/api/pos/anular-venta", { facturaId: 42 }))
    expect(res.status).toBe(200)
  })
})
