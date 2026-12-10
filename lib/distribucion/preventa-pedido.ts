/**
 * Gancho de crédito y precio de lista para el pedido del preventista.
 * No abre transacción: el alta sigue en VentasService; acá solo se decide si se puede.
 */
import { prisma } from "@/lib/prisma"
import {
  evaluarLimiteCredito,
  precioDeLista,
  sumarDeudaAbierta,
  type EvaluacionLimiteCredito,
} from "@/lib/distribucion/preventa-reglas"

/** Misma alícuota fija que VentasService.crearPedidoVenta (subtotal + 21%). */
const IVA_PEDIDO = 0.21

export const CLAVE_LIMITE_CREDITO_DEFAULT = "limite_credito_default"

export interface LineaAltaPedido {
  productoId?: number
  descripcion: string
  cantidad: number
  precioUnitario?: number
  /** true solo si un supervisor fijó este precio. El catálogo del preventista no lo es. */
  precioExplicitoSupervisor?: boolean
}

export type GateCredito =
  | { ok: true; alerta: EvaluacionLimiteCredito | null }
  | { ok: false; status: 404 | 409; body: Record<string, unknown> }

export type PrepararAltaPedido =
  | {
      ok: true
      lineas: LineaAltaPedido[]
      usarListaPrecios: boolean
      alerta: EvaluacionLimiteCredito | null
    }
  | { ok: false; status: 404 | 409; body: Record<string, unknown> }

function aNumero(v: unknown): number {
  if (v == null) return 0
  if (typeof v === "number") return Number.isFinite(v) ? v : 0
  if (typeof v === "string") {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  if (typeof v === "object" && v !== null && "toNumber" in v && typeof (v as { toNumber: () => number }).toNumber === "function") {
    const n = (v as { toNumber: () => number }).toNumber()
    return Number.isFinite(n) ? n : 0
  }
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function esPrecioSupervisor(linea: LineaAltaPedido): boolean {
  return linea.precioExplicitoSupervisor === true && linea.precioUnitario != null && linea.precioUnitario > 0
}

function cuerpoBloqueo(ev: EvaluacionLimiteCredito): Record<string, unknown> {
  return {
    error: ev.motivo ?? "Supera el límite de crédito",
    motivo: ev.motivo ?? "Supera el límite de crédito",
    nivel: ev.nivel,
    permitido: false,
    deuda: ev.deuda,
    pedido: ev.pedido,
    tope: ev.tope,
    disponible: ev.disponible,
  }
}

async function contextoCredito(empresaId: number, clienteId: number) {
  const cliente = await prisma.cliente.findFirst({
    where: { id: clienteId, empresaId },
    select: { id: true, limiteCredito: true, descuentoPct: true, listaPrecioId: true },
  })
  if (!cliente) return null

  const [cuentas, parametro] = await Promise.all([
    prisma.cuentaCobrar.findMany({
      where: {
        clienteId,
        cliente: { empresaId },
        estado: { in: ["pendiente", "parcial", "vencida"] },
      },
      select: { saldo: true, estado: true },
    }),
    prisma.parametroFiscal.findFirst({
      where: { empresaId, clave: CLAVE_LIMITE_CREDITO_DEFAULT, activo: true },
      select: { valor: true },
    }),
  ])

  const filas = Array.isArray(cuentas) ? cuentas : []
  return {
    cliente,
    deudaAbierta: sumarDeudaAbierta(
      filas.map((c) => ({ saldo: aNumero(c.saldo), estado: String(c.estado) })),
    ),
    limiteDefault: parametro ? aNumero(parametro.valor) : undefined,
  }
}

function decidir(ctx: NonNullable<Awaited<ReturnType<typeof contextoCredito>>>, montoPedido: number): GateCredito {
  const ev = evaluarLimiteCredito({
    limiteCredito: aNumero(ctx.cliente.limiteCredito),
    deudaAbierta: ctx.deudaAbierta,
    montoPedido,
    limiteDefault: ctx.limiteDefault,
  })
  if (!ev.permitido) return { ok: false, status: 409, body: cuerpoBloqueo(ev) }
  return { ok: true, alerta: ev.nivel === "alerta" ? ev : null }
}

interface PreciosCliente {
  lista: Map<number, number>
  base: Map<number, number>
}

async function cargarPrecios(
  empresaId: number,
  listaPrecioId: number | null,
  productoIds: number[],
): Promise<PreciosCliente> {
  const lista = new Map<number, number>()
  const base = new Map<number, number>()
  if (productoIds.length === 0) return { lista, base }

  const [items, productos] = await Promise.all([
    listaPrecioId
      ? prisma.itemListaPrecio.findMany({
          where: {
            listaPrecioId,
            productoId: { in: productoIds },
            listaPrecio: { empresaId },
          },
          select: { productoId: true, precio: true },
        })
      : Promise.resolve([]),
    prisma.producto.findMany({
      where: { id: { in: productoIds }, empresaId },
      select: { id: true, precioVenta: true },
    }),
  ])

  for (const item of items ?? []) lista.set(item.productoId, aNumero(item.precio))
  for (const producto of productos ?? []) base.set(producto.id, aNumero(producto.precioVenta))
  return { lista, base }
}

function precioResuelto(linea: LineaAltaPedido, precios: PreciosCliente, descuentoPct: number): number {
  const id = linea.productoId
  return precioDeLista({
    precioBase: (id != null ? precios.base.get(id) : undefined) ?? linea.precioUnitario ?? 0,
    precioLista: id != null && precios.lista.has(id) ? precios.lista.get(id)! : null,
    descuentoPct,
  })
}

/**
 * Antes de crear el borrador. Canal VENDEDOR_RUTA reemplaza el precio de catálogo
 * por lista del cliente + descuentoPct, salvo precioExplicitoSupervisor.
 * El monto que se compara con el límite es el total que va a guardar el pedido (con IVA 21%).
 */
export async function prepararAltaPedido(input: {
  empresaId: number
  clienteId: number
  canal?: string
  lineas: LineaAltaPedido[]
}): Promise<PrepararAltaPedido> {
  const ctx = await contextoCredito(input.empresaId, input.clienteId)
  if (!ctx) return { ok: false, status: 404, body: { error: "Cliente no encontrado" } }

  const esRuta = (input.canal ?? "").toUpperCase() === "VENDEDOR_RUTA"
  const faltaPrecio = input.lineas.some((l) => !(l.precioUnitario != null && l.precioUnitario > 0))
  const productoIds = [...new Set(input.lineas.map((l) => l.productoId).filter((id): id is number => id != null))]
  const precios =
    esRuta || faltaPrecio
      ? await cargarPrecios(input.empresaId, ctx.cliente.listaPrecioId, productoIds)
      : { lista: new Map<number, number>(), base: new Map<number, number>() }
  const descuento = aNumero(ctx.cliente.descuentoPct)

  const lineas = esRuta
    ? input.lineas.map((linea) => {
        if (esPrecioSupervisor(linea)) return linea
        return { ...linea, precioUnitario: precioResuelto(linea, precios, descuento) }
      })
    : input.lineas

  let subtotal = 0
  for (const linea of lineas) {
    if (linea.precioUnitario != null && linea.precioUnitario > 0) {
      subtotal += linea.cantidad * linea.precioUnitario
      continue
    }
    if (!esRuta) {
      subtotal += linea.cantidad * precioResuelto(linea, precios, descuento)
    }
  }

  const gate = decidir(ctx, subtotal + subtotal * IVA_PEDIDO)
  if (!gate.ok) return gate
  return {
    ok: true,
    lineas,
    usarListaPrecios: !esRuta,
    alerta: gate.alerta,
  }
}

/** Antes de confirmar un pedido ya grabado. Cliente de otra empresa → 404. */
export async function evaluarCreditoAlConfirmar(empresaId: number, pedidoId: number): Promise<GateCredito> {
  const pedido = await prisma.pedidoVenta.findFirst({
    where: { id: pedidoId, empresaId },
    select: { id: true, clienteId: true, total: true },
  })
  if (!pedido) return { ok: false, status: 404, body: { error: "Pedido no encontrado" } }

  const ctx = await contextoCredito(empresaId, pedido.clienteId)
  if (!ctx) return { ok: false, status: 404, body: { error: "Cliente no encontrado" } }
  return decidir(ctx, aNumero(pedido.total))
}
