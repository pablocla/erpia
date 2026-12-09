/**
 * G-04 — Estudio contable multi-empresa: consentimiento explícito, aislamiento cross-tenant,
 * semáforo (estados reales de Factura + plan) y roles que pueden otorgar/revocar acceso.
 * Prisma en memoria; rutas reales.
 */
import { describe, it, expect, beforeEach, vi } from "vitest"
import { NextRequest } from "next/server"

type Link = {
  id: number
  estudioEmpresaId: number
  clienteEmpresaId: number
  permisos: string
  activo: boolean
  notas: string | null
  createdAt: Date
}

const db = vi.hoisted(() => ({
  links: [] as Array<Record<string, any>>,
  empresas: [] as Array<Record<string, any>>,
  facturas: [] as Array<Record<string, any>>,
  seq: 1,
}))
const mockAuth = vi.hoisted(() => vi.fn())
const trialPor = vi.hoisted(() => ({ map: {} as Record<number, any> }))
const mockPartner = vi.hoisted(() => vi.fn())
const mockGenerarPack = vi.hoisted(() => vi.fn())

function matchLink(l: Link, where: Record<string, any>) {
  return Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && "startsWith" in v) return String((l as any)[k] ?? "").startsWith(v.startsWith)
    return (l as any)[k] === v
  })
}

vi.mock("@/lib/prisma", () => {
  const withEmpresas = (l: Link, include?: Record<string, any>) => ({
    ...l,
    clienteEmpresa: include?.clienteEmpresa ? db.empresas.find((e) => e.id === l.clienteEmpresaId) : undefined,
    estudioEmpresa: include?.estudioEmpresa ? db.empresas.find((e) => e.id === l.estudioEmpresaId) : undefined,
  })
  const inRange = (f: any, where: any) =>
    f.empresaId === where.empresaId &&
    f.createdAt >= where.createdAt.gte &&
    (!where.estado?.in || where.estado.in.includes(f.estado)) &&
    (where.estado?.not === undefined || f.estado !== where.estado.not)
  return {
    prisma: {
      contadorClienteLink: {
        findMany: vi.fn(async ({ where, include }: any) =>
          (db.links as Link[]).filter((l) => matchLink(l, where)).map((l) => withEmpresas(l, include)),
        ),
        findFirst: vi.fn(async ({ where }: any) => (db.links as Link[]).find((l) => matchLink(l, where)) ?? null),
        findUnique: vi.fn(async ({ where }: any) => {
          const k = where.estudioEmpresaId_clienteEmpresaId
          return (db.links as Link[]).find((l) => l.estudioEmpresaId === k.estudioEmpresaId && l.clienteEmpresaId === k.clienteEmpresaId) ?? null
        }),
        upsert: vi.fn(async ({ where, update, create }: any) => {
          const k = where.estudioEmpresaId_clienteEmpresaId
          const cur = (db.links as Link[]).find((l) => l.estudioEmpresaId === k.estudioEmpresaId && l.clienteEmpresaId === k.clienteEmpresaId)
          if (cur) {
            for (const [key, v] of Object.entries(update)) if (v !== undefined) (cur as any)[key] = v
            return cur
          }
          const row: Link = { id: db.seq++, createdAt: new Date(), notas: null, ...create }
          db.links.push(row)
          return row
        }),
        updateMany: vi.fn(async ({ where, data }: any) => {
          const rows = (db.links as Link[]).filter((l) => matchLink(l, where))
          rows.forEach((r) => Object.assign(r, data))
          return { count: rows.length }
        }),
      },
      empresa: {
        findUnique: vi.fn(async ({ where }: any) => db.empresas.find((e) => e.id === where.id) ?? null),
        findFirst: vi.fn(async ({ where }: any) => {
          const cuits = (where.OR ?? []).map((o: any) => o.cuit)
          return db.empresas.find((e) => cuits.includes(e.cuit)) ?? null
        }),
      },
      factura: {
        count: vi.fn(async ({ where }: any) => db.facturas.filter((f) => inRange(f, where)).length),
        aggregate: vi.fn(async ({ where }: any) => ({
          _sum: { total: db.facturas.filter((f) => inRange(f, where)).reduce((a, f) => a + f.total, 0) },
        })),
      },
      compra: { count: vi.fn(async () => 0) },
      producto: { count: vi.fn(async () => 0) },
      cliente: { count: vi.fn(async () => 0) },
    },
  }
})

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: mockAuth,
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ empresaId, ...extra }),
}))
vi.mock("@/lib/comercial/trial-service", () => ({
  getTrialStatus: vi.fn(async (id: number) => trialPor.map[id] ?? { diasRestantes: 10, expirado: false }),
}))
vi.mock("@/lib/partners/affiliate-service", () => ({ getPartnerDashboard: mockPartner }))
vi.mock("@/lib/impuestos/pack-contador-service", () => ({ packContadorService: { generarPack: mockGenerarPack } }))
vi.mock("@/lib/impuestos/iva-service", () => ({ IVAService: class {} }))
vi.mock("@/lib/impuestos/citi-service", () => ({ generarCITIVentas: vi.fn(), generarCITICompras: vi.fn() }))

import {
  ESTADOS_CAE_PENDIENTE_O_RECHAZADO,
  evaluarSemaforoEstudio,
  listClientesDelEstudio,
  normalizarPermisoContador,
  resumenComisionesEstudio,
} from "@/lib/contador/multi-empresa-service"
import { GET as getClientes, POST as postClientes } from "@/app/api/contador/clientes/route"
import { GET as getResumen } from "@/app/api/contador/clientes/[empresaId]/resumen/route"
import { GET as getExport } from "@/app/api/contador/clientes/[empresaId]/export-iva/route"

const ESTUDIO = 10
const OTRO_ESTUDIO = 11
const CLIENTE = 20
const AJENO = 30

function loginComo(empresaId: number, rol = "dueno") {
  mockAuth.mockResolvedValue({ ok: true, auth: { empresaId, userId: empresaId * 100, email: `u${empresaId}@x.com`, rol } })
}
const post = (body: unknown) =>
  postClientes(new NextRequest("http://localhost/api/contador/clientes", { method: "POST", body: JSON.stringify(body) }))
const get = () => getClientes(new NextRequest("http://localhost/api/contador/clientes"))
const resumen = (id: number) =>
  getResumen(new NextRequest(`http://localhost/api/contador/clientes/${id}/resumen`), { params: Promise.resolve({ empresaId: String(id) }) })
const exportar = (id: number, formato = "pack") =>
  getExport(new NextRequest(`http://localhost/api/contador/clientes/${id}/export-iva?mes=11&anio=2026&formato=${formato}`), {
    params: Promise.resolve({ empresaId: String(id) }),
  })
const linkDe = (e: number, c: number) => (db.links as Link[]).find((l) => l.estudioEmpresaId === e && l.clienteEmpresaId === c)

beforeEach(() => {
  db.links = []
  db.facturas = []
  db.seq = 1
  db.empresas = [ESTUDIO, OTRO_ESTUDIO, CLIENTE, AJENO].map((id) => ({
    id,
    nombre: `Empresa ${id}`,
    razonSocial: `RS ${id}`,
    cuit: `30-0000000${id}-1`,
    email: `e${id}@x.com`,
    rubro: "kiosco",
    mpSubscriptionStatus: null,
    trialExpiresAt: null,
  }))
  trialPor.map = {}
  mockGenerarPack.mockReset()
  mockGenerarPack.mockResolvedValue({ buffer: Buffer.from("zip"), meta: { periodo: "2026-11" }, filename: "pack.zip" })
  mockPartner.mockReset()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("G-04 consentimiento explícito + aislamiento cross-tenant", () => {
  it("sin aceptación: ni métricas ni exportación (403); con aceptación explícita del cliente: 200; al revocar vuelve el 403", async () => {
    // 1) el estudio invita → link inactivo
    loginComo(ESTUDIO)
    const inv = await post({ action: "invitar", clienteEmpresaId: CLIENTE })
    expect(inv.status).toBe(200)
    expect(linkDe(ESTUDIO, CLIENTE)).toMatchObject({ activo: false })
    expect((await resumen(CLIENTE)).status).toBe(403)
    expect((await exportar(CLIENTE, "pack")).status).toBe(403)
    expect((await exportar(CLIENTE, "citi")).status).toBe(403)
    expect((await exportar(CLIENTE, "csv")).status).toBe(403)
    expect(mockGenerarPack).not.toHaveBeenCalled()
    const lista = await (await get()).json()
    expect(lista.clientes).toHaveLength(0) // la invitación pendiente no lista al cliente en el portal

    // 2) el cliente ve la invitación y la acepta con un clic
    loginComo(CLIENTE)
    const vistaCliente = await (await get()).json()
    expect(vistaCliente.invitacionesPendientes).toHaveLength(1)
    expect(vistaCliente.invitacionesPendientes[0].estudioEmpresaId ?? vistaCliente.invitacionesPendientes[0].estudioEmpresa?.id).toBe(ESTUDIO)
    const ok = await post({ action: "autorizar_estudio", estudioCuitOrId: String(ESTUDIO) })
    expect(ok.status).toBe(200)
    expect(linkDe(ESTUDIO, CLIENTE)).toMatchObject({ activo: true, permisos: "lectura_fiscal", notas: "AUTORIZADA" })

    // 3) ahora sí: lectura y export
    loginComo(ESTUDIO)
    expect((await resumen(CLIENTE)).status).toBe(200)
    const exp = await exportar(CLIENTE, "pack")
    expect(exp.status).toBe(200)
    expect(exp.headers.get("X-Cliente-Empresa-Id")).toBe(String(CLIENTE))
    expect(mockGenerarPack).toHaveBeenCalledWith(CLIENTE, 11, 2026)
    expect((await (await get()).json()).clientes.map((c: any) => c.empresa.id)).toEqual([CLIENTE])

    // 4) el cliente revoca → 403 de nuevo y no reaparece como "invitación pendiente"
    loginComo(CLIENTE)
    expect((await post({ action: "desvincular", estudioEmpresaId: ESTUDIO })).status).toBe(200)
    expect(linkDe(ESTUDIO, CLIENTE)).toMatchObject({ activo: false, notas: "DESVINCULADA" })
    expect((await (await get()).json()).invitacionesPendientes).toHaveLength(0)
    loginComo(ESTUDIO)
    expect((await resumen(CLIENTE)).status).toBe(403)
    expect((await exportar(CLIENTE, "pack")).status).toBe(403)
  })

  it("cross-tenant: un estudio autorizado por A no ve a B; otro estudio no hereda el acceso; empresa sin link no ve a nadie", async () => {
    db.links.push(
      { id: 1, estudioEmpresaId: ESTUDIO, clienteEmpresaId: CLIENTE, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() },
      { id: 2, estudioEmpresaId: OTRO_ESTUDIO, clienteEmpresaId: AJENO, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() },
    )
    loginComo(ESTUDIO)
    expect((await resumen(CLIENTE)).status).toBe(200)
    expect((await resumen(AJENO)).status).toBe(403)
    expect((await exportar(AJENO, "pack")).status).toBe(403)
    expect((await (await get()).json()).clientes.map((c: any) => c.empresa.id)).toEqual([CLIENTE])

    loginComo(OTRO_ESTUDIO)
    expect((await resumen(CLIENTE)).status).toBe(403)
    expect((await exportar(CLIENTE, "csv")).status).toBe(403)

    loginComo(AJENO) // un comercio común tampoco puede leer a otro
    expect((await resumen(CLIENTE)).status).toBe(403)
    expect((await exportar(CLIENTE, "pack")).status).toBe(403)
    expect(mockGenerarPack).not.toHaveBeenCalled()
  })

  it("el cliente no puede aceptar/revocar el vínculo de otro cliente: autorizar_estudio y desvincular solo operan sobre su propia empresa", async () => {
    db.links.push({ id: 1, estudioEmpresaId: ESTUDIO, clienteEmpresaId: AJENO, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() })
    loginComo(CLIENTE)
    await post({ action: "desvincular", estudioEmpresaId: ESTUDIO })
    await post({ action: "rechazar_invitacion", estudioEmpresaId: ESTUDIO })
    expect(linkDe(ESTUDIO, AJENO)).toMatchObject({ activo: true }) // intacto
    // autorizar crea el link propio, nunca toca el de AJENO
    await post({ action: "autorizar_estudio", estudioCuitOrId: String(ESTUDIO) })
    expect(linkDe(ESTUDIO, CLIENTE)).toMatchObject({ activo: true })
    expect(linkDe(ESTUDIO, AJENO)).toMatchObject({ activo: true })
  })

  it("el estudio solo puede desvincular a sus propios clientes (no a los de otro estudio)", async () => {
    db.links.push({ id: 1, estudioEmpresaId: OTRO_ESTUDIO, clienteEmpresaId: CLIENTE, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() })
    loginComo(ESTUDIO)
    await post({ action: "desvincular", clienteEmpresaId: CLIENTE })
    expect(linkDe(OTRO_ESTUDIO, CLIENTE)).toMatchObject({ activo: true })
  })

  it("rechazar: queda RECHAZADA, el estudio sigue en 403 y no hay invitación pendiente", async () => {
    loginComo(ESTUDIO)
    await post({ action: "invitar", clienteEmpresaId: CLIENTE })
    loginComo(CLIENTE)
    expect((await post({ action: "rechazar_invitacion", estudioEmpresaId: ESTUDIO })).status).toBe(200)
    expect(linkDe(ESTUDIO, CLIENTE)).toMatchObject({ activo: false, notas: "RECHAZADA" })
    expect((await (await get()).json()).invitacionesPendientes).toHaveLength(0)
    loginComo(ESTUDIO)
    expect((await resumen(CLIENTE)).status).toBe(403)
  })

  it("el estudio que desvincula un link activo no lo hace reaparecer como invitación pendiente del cliente", async () => {
    db.links.push({ id: 1, estudioEmpresaId: ESTUDIO, clienteEmpresaId: CLIENTE, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() })
    loginComo(ESTUDIO)
    await post({ action: "desvincular", clienteEmpresaId: CLIENTE })
    loginComo(CLIENTE)
    expect((await (await get()).json()).invitacionesPendientes).toHaveLength(0)
  })

  it("permisos: el cliente siempre otorga el mínimo (lectura_fiscal) y valores fuera de catálogo se normalizan", async () => {
    loginComo(ESTUDIO)
    await post({ action: "invitar", clienteEmpresaId: CLIENTE, permisos: "admin_total" })
    expect(linkDe(ESTUDIO, CLIENTE)?.permisos).toBe("lectura_fiscal")
    await post({ action: "invitar", clienteEmpresaId: CLIENTE, permisos: "full_ro" })
    expect(linkDe(ESTUDIO, CLIENTE)?.permisos).toBe("full_ro")
    loginComo(CLIENTE)
    await post({ action: "autorizar_estudio", estudioCuitOrId: String(ESTUDIO) })
    expect(linkDe(ESTUDIO, CLIENTE)?.permisos).toBe("lectura_fiscal")
    expect(normalizarPermisoContador(undefined)).toBe("lectura_fiscal")
    expect(normalizarPermisoContador({ x: 1 })).toBe("lectura_fiscal")
    expect(normalizarPermisoContador("export")).toBe("export")
  })

  it("autorizar por CUIT del estudio funciona y un CUIT inexistente no crea nada", async () => {
    loginComo(CLIENTE)
    expect((await post({ action: "autorizar_estudio", estudioCuitOrId: "30-000000010-1" })).status).toBe(200)
    expect(linkDe(ESTUDIO, CLIENTE)?.activo).toBe(true)
    db.links = []
    expect((await post({ action: "autorizar_estudio", estudioCuitOrId: "99-99999999-9" })).status).toBe(500)
    expect(db.links).toHaveLength(0)
  })

  it("no se puede invitar a la propia empresa", async () => {
    loginComo(ESTUDIO)
    expect((await post({ action: "invitar", clienteEmpresaId: ESTUDIO })).status).toBe(500)
    expect(db.links).toHaveLength(0)
  })
})

describe("G-04 roles: otorgar/revocar acceso fiscal a terceros es del dueño", () => {
  it.each(["cajero", "mozo", "vendedor_ruta", "gerente", "deposito", "contador"])(
    "rol %s NO puede autorizar, rechazar ni desvincular un estudio (403, sin cambios)",
    async (rol) => {
      db.links.push({ id: 1, estudioEmpresaId: ESTUDIO, clienteEmpresaId: CLIENTE, permisos: "lectura_fiscal", activo: false, notas: "PENDIENTE_AUTORIZACION", createdAt: new Date() })
      loginComo(CLIENTE, rol)
      for (const body of [
        { action: "autorizar_estudio", estudioCuitOrId: String(ESTUDIO) },
        { action: "rechazar_invitacion", estudioEmpresaId: ESTUDIO },
        { action: "desvincular", estudioEmpresaId: ESTUDIO },
      ]) {
        const res = await post(body)
        expect(res.status).toBe(403)
        expect((await res.json()).codigo).toBe("PERMISO_DENEGADO")
      }
      expect(linkDe(ESTUDIO, CLIENTE)).toMatchObject({ activo: false, notas: "PENDIENTE_AUTORIZACION" })
    },
  )

  it.each(["cajero", "mozo", "vendedor_ruta", "gerente"])("rol %s NO puede invitar clientes ni desvincular como estudio", async (rol) => {
    db.links.push({ id: 1, estudioEmpresaId: ESTUDIO, clienteEmpresaId: AJENO, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() })
    loginComo(ESTUDIO, rol)
    expect((await post({ action: "invitar", clienteEmpresaId: CLIENTE })).status).toBe(403)
    expect((await post({ action: "desvincular", clienteEmpresaId: AJENO })).status).toBe(403)
    expect(linkDe(ESTUDIO, CLIENTE)).toBeUndefined()
    expect(linkDe(ESTUDIO, AJENO)?.activo).toBe(true)
  })

  it("el rol contador sí puede invitar y desvincular desde el estudio; alias administrador/propietario cuentan como dueño", async () => {
    loginComo(ESTUDIO, "contador")
    expect((await post({ action: "invitar", clienteEmpresaId: CLIENTE })).status).toBe(200)
    loginComo(CLIENTE, "administrador")
    expect((await post({ action: "autorizar_estudio", estudioCuitOrId: String(ESTUDIO) })).status).toBe(200)
    loginComo(ESTUDIO, "contador")
    expect((await post({ action: "desvincular", clienteEmpresaId: CLIENTE })).status).toBe(200)
    expect(linkDe(ESTUDIO, CLIENTE)?.activo).toBe(false)
    loginComo(CLIENTE, "propietario")
    expect((await post({ action: "autorizar_estudio", estudioCuitOrId: String(ESTUDIO) })).status).toBe(200)
  })

  it("sin sesión: 401 y no toca nada", async () => {
    const { NextResponse } = await import("next/server")
    mockAuth.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "No autorizado" }, { status: 401 }) })
    expect((await post({ action: "autorizar_estudio", estudioCuitOrId: String(ESTUDIO) })).status).toBe(401)
    expect((await resumen(CLIENTE)).status).toBe(401)
    expect((await exportar(CLIENTE)).status).toBe(401)
    expect(db.links).toHaveLength(0)
  })
})

describe("G-04 semáforo", () => {
  const hoy = new Date()
  const fac = (empresaId: number, estado: string, total = 1000) => ({ empresaId, estado, total, createdAt: new Date(hoy.getFullYear(), hoy.getMonth(), Math.max(1, hoy.getDate())) })

  it("los estados reales rechazada_afip y pendiente_cae son rojo (antes rechazada_afip no se contaba)", async () => {
    expect(ESTADOS_CAE_PENDIENTE_O_RECHAZADO).toContain("rechazada_afip")
    db.links.push({ id: 1, estudioEmpresaId: ESTUDIO, clienteEmpresaId: CLIENTE, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() })
    db.facturas.push(fac(CLIENTE, "emitida"), fac(CLIENTE, "rechazada_afip"), fac(CLIENTE, "pendiente_cae"), fac(AJENO, "rechazada_afip"))
    const [c] = await listClientesDelEstudio(ESTUDIO)
    expect(c.indicadores.semaforo).toBe("rojo")
    expect(c.indicadores.caePendientes).toBe(2) // no cuenta las facturas de otra empresa
    expect(c.indicadores.motivos).toContain("cae_pendiente_o_rechazado")
  })

  it("verde con comprobantes emitidos; amarillo sin comprobantes en el mes", async () => {
    db.links.push(
      { id: 1, estudioEmpresaId: ESTUDIO, clienteEmpresaId: CLIENTE, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() },
      { id: 2, estudioEmpresaId: ESTUDIO, clienteEmpresaId: AJENO, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() },
    )
    db.facturas.push(fac(CLIENTE, "emitida", 500), fac(CLIENTE, "emitida", 700), fac(CLIENTE, "anulada", 999))
    const res = await listClientesDelEstudio(ESTUDIO)
    const a = res.find((r) => r.empresa.id === CLIENTE)!
    const b = res.find((r) => r.empresa.id === AJENO)!
    expect(a.indicadores).toMatchObject({ semaforo: "verde", facturasMes: 3, ventasMesArs: 1200 })
    expect(b.indicadores).toMatchObject({ semaforo: "amarillo", facturasMes: 0 })
  })

  it("reglas puras: plan pausado/cancelado = rojo; trial vencido = rojo salvo que ya pague; trial por vencer = amarillo", () => {
    const base = { caePendientes: 0, facturasMes: 5, trial: { expirado: false, diasRestantes: 20 } }
    expect(evaluarSemaforoEstudio(base).semaforo).toBe("verde")
    expect(evaluarSemaforoEstudio({ ...base, planEstado: "paused" })).toMatchObject({ semaforo: "rojo", motivos: ["plan_pausado_o_cancelado"] })
    expect(evaluarSemaforoEstudio({ ...base, planEstado: "cancelled" }).semaforo).toBe("rojo")
    expect(evaluarSemaforoEstudio({ ...base, trial: { expirado: true, diasRestantes: 0 } })).toMatchObject({ semaforo: "rojo", motivos: ["trial_vencido"] })
    expect(evaluarSemaforoEstudio({ ...base, trial: { expirado: true, diasRestantes: 0 }, planEstado: "authorized" }).semaforo).toBe("verde")
    expect(evaluarSemaforoEstudio({ ...base, trial: { expirado: false, diasRestantes: 2 } })).toMatchObject({ semaforo: "amarillo", motivos: ["trial_por_vencer"] })
    expect(evaluarSemaforoEstudio({ ...base, trial: { expirado: false, diasRestantes: 2 }, planEstado: "authorized" }).semaforo).toBe("verde")
    expect(evaluarSemaforoEstudio({ caePendientes: 0, facturasMes: 0, trial: null }).semaforo).toBe("amarillo")
    expect(evaluarSemaforoEstudio({ caePendientes: 1, facturasMes: 0, trial: null }).semaforo).toBe("rojo")
    expect(evaluarSemaforoEstudio({ ...base, planEstado: "pending" }).semaforo).toBe("verde")
  })

  it("trial vencido en un cliente que ya paga no queda en rojo (integración con listClientesDelEstudio)", async () => {
    db.links.push({ id: 1, estudioEmpresaId: ESTUDIO, clienteEmpresaId: CLIENTE, permisos: "lectura_fiscal", activo: true, notas: "AUTORIZADA", createdAt: new Date() })
    db.facturas.push(fac(CLIENTE, "emitida"))
    trialPor.map[CLIENTE] = { diasRestantes: 0, expirado: true }
    expect((await listClientesDelEstudio(ESTUDIO))[0].indicadores.semaforo).toBe("rojo")
    db.empresas.find((e) => e.id === CLIENTE)!.mpSubscriptionStatus = "authorized"
    const [c] = await listClientesDelEstudio(ESTUDIO)
    expect(c.indicadores).toMatchObject({ semaforo: "verde", planEstado: "authorized" })
  })
})

describe("G-04 comisiones de partner", () => {
  it("GET incluye comisiones del partner del usuario y link de autorización propio", async () => {
    mockPartner.mockResolvedValue({
      billetera: { disponible: 1500, pendiente: 300, liquidado: 900 },
      kpis: { referidosTotal: 4, referidosPagos: 3 },
      contadorGratis: { elegible: true },
      referralUrl: "https://claver.com.ar/r/abc",
    })
    loginComo(ESTUDIO)
    const j = await (await get()).json()
    expect(mockPartner).toHaveBeenCalledWith(ESTUDIO * 100)
    expect(j.invitacionLink).toBe(`/dashboard/contador?autorizar=${ESTUDIO}`)
    expect(j.comisiones).toMatchObject({ tienePerfilPartner: true, disponibleArs: 1500, pendienteArs: 300, liquidadoArs: 900, referidosTotal: 4, referidosPagos: 3, contadorGratisElegible: true })
  })

  it("sin perfil de partner o con error devuelve ceros, sin romper el portal", async () => {
    mockPartner.mockResolvedValueOnce(null)
    expect(await resumenComisionesEstudio(1)).toMatchObject({ tienePerfilPartner: false, disponibleArs: 0 })
    mockPartner.mockRejectedValueOnce(new Error("boom"))
    expect(await resumenComisionesEstudio(1)).toMatchObject({ tienePerfilPartner: false, referidosTotal: 0 })
  })
})
