/**
 * Comanda real por mesa (persistida) — usada por la carta QR pública y por /mozo.
 *
 * - La mesa se valida contra la empresa (mesa → salón → empresaId).
 * - Nombre y precio de cada línea salen SIEMPRE de la DB (Producto.precioVenta),
 *   nunca del cliente.
 * - La comanda nace en "enviada_cocina" para que la vea el KDS existente (/api/cocina).
 * - Si la mesa ya tiene una comanda abierta, las líneas nuevas se SUMAN a esa comanda
 *   (estado de líneas previas intacto) y la comanda vuelve a "enviada_cocina": así el POS
 *   modo Mesa (que carga comandas[0] y cierra una sola) cobra todo junto.
 * - No toca POS, caja, stock ni AFIP: solo Comanda / LineaComanda / Mesa.estado.
 */
import { prisma } from "@/lib/prisma"
import { BAR_DEMO_ALIAS, BAR_DEMO_CUIT } from "./bar-demo-constants"

export const MAX_LINEAS_PEDIDO = 30
export const MAX_CANTIDAD_LINEA = 20

export interface LineaPedidoInput {
  productoId: number
  cantidad: number
  notas?: string
}

export interface CrearComandaMesaInput {
  empresaId: number
  mesaId: number
  lineas: LineaPedidoInput[]
  origen: "qr" | "mozo"
  mozo?: string
  comensales?: number
  notas?: string
  /** Carta QR: solo productos publicados como plato (esPlato=true). */
  soloPlatos?: boolean
}

export type ResultadoServicio<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 404 | 409; error: string }

export interface MesaResuelta {
  id: number
  numero: number
  salonId: number
  salonNombre: string
}

/**
 * Resuelve `?mesa=<numero>` (y opcional `salon=<id>`) dentro de una empresa.
 * Si dos salones tienen el mismo número y no viene salón → 409 (ambigua).
 */
/**
 * Opt-in por empresa (FeatureEmpresa) para recibir pedidos anónimos desde el QR.
 * Por defecto APAGADA: solo cuenta un override explícito activado=true en FeatureEmpresa
 * (no cae al default del rubro). Hoy la enciende únicamente el seed del bar demo.
 */
export const FEATURE_MENU_QR_PEDIDOS = "menu_qr_pedidos"

export async function pedidosQrHabilitados(empresaId: number): Promise<boolean> {
  const f = await prisma.featureEmpresa.findUnique({
    where: { empresaId_featureKey: { empresaId, featureKey: FEATURE_MENU_QR_PEDIDOS } },
    select: { activado: true },
  })
  return f?.activado === true
}

/**
 * `{empresaId}` de la URL pública: entero o alias `bar-demo` (por CUIT DEMO-BAR-0001).
 * Solo resuelve empresas con carta publicada (≥1 plato activo): así el GET público no sirve
 * para listar nombres de empresas por id (sin carta → null → 404, sin nombre).
 */
export async function resolverEmpresaPublica(raw: string): Promise<{ id: number; nombre: string } | null> {
  const fetchEmpresaYPlatos = async () => {
    let empresa: { id: number; nombre: string } | null = null
    if (raw === BAR_DEMO_ALIAS) {
      empresa = await prisma.empresa.findUnique({ where: { cuit: BAR_DEMO_CUIT }, select: { id: true, nombre: true } })
    } else {
      const id = Number(raw)
      if (!Number.isInteger(id) || id <= 0) return { empresa: null, platos: 0 }
      empresa = await prisma.empresa.findUnique({ where: { id }, select: { id: true, nombre: true } })
    }
    if (!empresa) return { empresa: null, platos: 0 }
    const platos = await prisma.producto.count({
      where: { empresaId: empresa.id, esPlato: true, activo: true, deletedAt: null },
    })
    return { empresa, platos }
  }

  let { empresa, platos } = await fetchEmpresaYPlatos()
  if (raw === BAR_DEMO_ALIAS && (!empresa || platos === 0)) {
    try {
      const { seedBarDemo } = await import("@/lib/provisioning/seed-bar-demo")
      await seedBarDemo()
      const refreshed = await fetchEmpresaYPlatos()
      empresa = refreshed.empresa
      platos = refreshed.platos
    } catch (err) {
      console.warn("[resolverEmpresaPublica] Error auto-sembrando bar-demo:", err)
    }
  }

  return empresa && platos > 0 ? empresa : null
}

export async function resolverMesaPublica(
  empresaId: number,
  mesaNumero: number,
  salonId?: number,
): Promise<ResultadoServicio<MesaResuelta>> {
  if (!Number.isInteger(mesaNumero) || mesaNumero <= 0) {
    return { ok: false, status: 400, error: "Mesa inválida" }
  }
  const mesas = await prisma.mesa.findMany({
    where: {
      numero: mesaNumero,
      ...(salonId ? { salonId } : {}),
      salon: { empresaId, activo: true },
    },
    select: { id: true, numero: true, salonId: true, salon: { select: { nombre: true } } },
    take: 2,
  })
  if (mesas.length === 0) return { ok: false, status: 404, error: "Mesa no encontrada" }
  if (mesas.length > 1) {
    return { ok: false, status: 409, error: "Hay más de un salón con esa mesa: falta el salón en el QR" }
  }
  const m = mesas[0]
  return { ok: true, data: { id: m.id, numero: m.numero, salonId: m.salonId, salonNombre: m.salon.nombre } }
}

export function validarLineasPedido(lineas: unknown): ResultadoServicio<LineaPedidoInput[]> {
  if (!Array.isArray(lineas) || lineas.length === 0) {
    return { ok: false, status: 400, error: "El pedido no tiene ítems" }
  }
  if (lineas.length > MAX_LINEAS_PEDIDO) {
    return { ok: false, status: 400, error: `Máximo ${MAX_LINEAS_PEDIDO} ítems por pedido` }
  }
  const out: LineaPedidoInput[] = []
  for (const raw of lineas) {
    const l = raw as Record<string, unknown>
    const productoId = Number(l?.productoId)
    const cantidad = Number(l?.cantidad)
    if (!Number.isInteger(productoId) || productoId <= 0) {
      return { ok: false, status: 400, error: "Producto inválido" }
    }
    if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > MAX_CANTIDAD_LINEA) {
      return { ok: false, status: 400, error: `Cantidad inválida (1 a ${MAX_CANTIDAD_LINEA})` }
    }
    const notas = typeof l.notas === "string" && l.notas.trim() ? l.notas.trim().slice(0, 200) : undefined
    out.push({ productoId, cantidad, notas })
  }
  return { ok: true, data: out }
}

export async function crearComandaMesa(input: CrearComandaMesaInput) {
  const { empresaId, mesaId } = input

  const mesa = await prisma.mesa.findFirst({
    where: { id: mesaId, salon: { empresaId } },
    select: { id: true, numero: true },
  })
  if (!mesa) return { ok: false as const, status: 404 as const, error: "Mesa no encontrada" }

  const ids = Array.from(new Set(input.lineas.map((l) => l.productoId)))
  const productos = await prisma.producto.findMany({
    where: {
      id: { in: ids },
      empresaId,
      activo: true,
      deletedAt: null,
      ...(input.soloPlatos ? { esPlato: true } : {}),
    },
    select: { id: true, nombre: true, precioVenta: true },
  })
  if (productos.length !== ids.length) {
    return { ok: false as const, status: 404 as const, error: "Producto no disponible" }
  }
  const porId = new Map(productos.map((p) => [p.id, p]))

  const lineasData = input.lineas.map((l) => {
    const p = porId.get(l.productoId)!
    return {
      productoId: p.id,
      nombre: p.nombre,
      precio: p.precioVenta,
      cantidad: l.cantidad,
      notas: l.notas,
    }
  })

  const resultado = await prisma.$transaction(async (tx) => {
    const abierta = await tx.comanda.findFirst({
      where: { mesaId: mesa.id, estado: { notIn: ["cerrada", "cancelada"] } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    })
    if (abierta) {
      await tx.lineaComanda.createMany({ data: lineasData.map((l) => ({ ...l, comandaId: abierta.id })) })
      await tx.comanda.update({ where: { id: abierta.id }, data: { estado: "enviada_cocina" } })
      await tx.mesa.update({ where: { id: mesa.id }, data: { estado: "ocupada" } })
      return { comandaId: abierta.id, agregada: true }
    }
    const cmd = await tx.comanda.create({
      data: {
        mesaId: mesa.id,
        estado: "enviada_cocina",
        comensales: input.comensales ?? 1,
        mozo: input.mozo ?? (input.origen === "qr" ? "QR mesa" : undefined),
        notas: input.notas,
        lineas: { create: lineasData },
      },
      select: { id: true },
    })
    await tx.mesa.update({ where: { id: mesa.id }, data: { estado: "ocupada" } })
    return { comandaId: cmd.id, agregada: false }
  })

  const total = lineasData.reduce((acc, l) => acc + Number(l.precio) * l.cantidad, 0)
  const totalItems = lineasData.reduce((acc, l) => acc + l.cantidad, 0)
  return {
    ok: true as const,
    data: { comandaId: resultado.comandaId, agregadaAComandaAbierta: resultado.agregada, total, totalItems, mesaNumero: mesa.numero },
  }
}

/** Path del QR de una mesa: `/menu/{empresaId}?mesa=N` (+ `&salon=ID` solo si el número se repite). */
export function pathQrMesa(empresaId: number, mesa: { numero: number; salonId: number }, numeroRepetido: boolean): string {
  const qs = new URLSearchParams({ mesa: String(mesa.numero) })
  if (numeroRepetido) qs.set("salon", String(mesa.salonId))
  return `/menu/${empresaId}?${qs.toString()}`
}

export async function listarQrMesas(empresaId: number) {
  const mesas = await prisma.mesa.findMany({
    where: { salon: { empresaId } },
    select: { id: true, numero: true, salonId: true, salon: { select: { nombre: true } } },
    orderBy: [{ salonId: "asc" }, { numero: "asc" }],
  })
  const conteo = new Map<number, number>()
  for (const m of mesas) conteo.set(m.numero, (conteo.get(m.numero) ?? 0) + 1)
  return mesas.map((m) => ({
    id: m.id,
    numero: m.numero,
    salonId: m.salonId,
    salonNombre: m.salon.nombre,
    path: pathQrMesa(empresaId, m, (conteo.get(m.numero) ?? 0) > 1),
  }))
}
