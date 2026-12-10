/**
 * Cierre de hoja de ruta.
 * No hay modelo Rendicion: el detalle queda en observaciones, entre marcas,
 * y los cheques no se insertan en Cheque (harían falta recibo y fechas obligatorias).
 * ParadaRuta no tiene estado parcial: el rechazo marca no_entregado y deja el detalle en observaciones.
 */
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { whereEmpresa } from "@/lib/auth/empresa-guard"
import { redondearArs } from "@/lib/distribucion/preventa-reglas"

export const MARCA_RENDICION_INICIO = "[[GB04_RENDICION]]"
export const MARCA_RENDICION_FIN = "[[/GB04_RENDICION]]"

const NOTA_CHEQUES =
  "Cheques y transferencias quedan en este JSON. No se crean Cheque ni Recibo: Cheque.fechaEmision y fechaVencimiento son obligatorias y el ciclo de vida cuelga de reciboId. Ver prisma/proposals/gb04-rendicion-hoja-ruta.sql."

export const rendicionHojaSchema = z.object({
  efectivoRendido: z.number().min(0),
  cheques: z
    .array(
      z.object({
        numero: z.string().min(1),
        banco: z.string().min(1),
        monto: z.number().positive(),
        fecha: z.string().optional(),
      }),
    )
    .default([]),
  transferencias: z
    .array(
      z.object({
        referencia: z.string().min(1),
        monto: z.number().positive(),
      }),
    )
    .default([]),
  rechazos: z
    .array(
      z.object({
        paradaId: z.number().int().positive(),
        productoId: z.number().int().positive(),
        cantidad: z.number().positive(),
        motivo: z.string().optional(),
      }),
    )
    .default([]),
  montoEsperado: z.number().min(0).optional(),
})

export type RendicionHojaInput = z.infer<typeof rendicionHojaSchema>

export interface RechazoRendicion {
  paradaId: number
  productoId: number
  cantidad: number
  motivo?: string
}

export interface RendicionResultado {
  hojaId: number
  estado: "finalizada"
  totalRendido: number
  montoEsperado: number | null
  diferencia: number | null
  tipo: "faltante" | "sobrante" | "ok"
  rechazos: RechazoRendicion[]
}

export interface RendicionPersistida extends RendicionResultado {
  efectivoRendido: number
  cheques: RendicionHojaInput["cheques"]
  transferencias: RendicionHojaInput["transferencias"]
  cerradoEn: string
  montoEsperadoOrigen: "body" | "paradas" | "desconocido"
  nota: string
}

export interface MovimientoRechazo {
  tipo: "entrada"
  cantidad: number
  motivo: string
  productoId: number
  depositoId: number | null
  empresaId: number
}

export function aplicarRechazo(input: {
  paradaId: number
  productoId: number
  cantidad: number
  motivo?: string
  empresaId: number
  depositoId?: number | null
}): { ok: true; movimiento: MovimientoRechazo } | { ok: false; error: string } {
  if (!Number.isFinite(input.cantidad) || input.cantidad <= 0) {
    return { ok: false, error: "Cantidad de rechazo inválida" }
  }
  if (!Number.isInteger(input.productoId) || input.productoId <= 0) {
    return { ok: false, error: "Producto inválido" }
  }
  const detalle = input.motivo?.trim()
  return {
    ok: true,
    movimiento: {
      tipo: "entrada",
      cantidad: input.cantidad,
      motivo: `Reingreso por rechazo en rendición (parada ${input.paradaId})${detalle ? `: ${detalle}` : ""}`,
      productoId: input.productoId,
      depositoId: input.depositoId ?? null,
      empresaId: input.empresaId,
    },
  }
}

export function calcularCierreRendicion(input: {
  efectivoRendido: number
  cheques: { monto: number }[]
  transferencias: { monto: number }[]
  montoEsperado: number | null
}): Pick<RendicionResultado, "totalRendido" | "montoEsperado" | "diferencia" | "tipo"> {
  const totalRendido = redondearArs(
    input.efectivoRendido +
      input.cheques.reduce((s, c) => s + c.monto, 0) +
      input.transferencias.reduce((s, t) => s + t.monto, 0),
  )
  if (input.montoEsperado == null) {
    return { totalRendido, montoEsperado: null, diferencia: null, tipo: "ok" }
  }
  const montoEsperado = redondearArs(input.montoEsperado)
  const diferencia = redondearArs(totalRendido - montoEsperado)
  const tipo = diferencia < 0 ? "faltante" : diferencia > 0 ? "sobrante" : "ok"
  return { totalRendido, montoEsperado, diferencia, tipo }
}

function aNumeroONull(v: unknown): number | null {
  if (v == null || v === "") return null
  if (typeof v === "object" && v !== null && "toNumber" in v && typeof (v as { toNumber: () => number }).toNumber === "function") {
    const n = (v as { toNumber: () => number }).toNumber()
    return Number.isFinite(n) ? n : null
  }
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Suma PedidoVenta.total de los envíos de la hoja. Sin datos → null (no inventa 0). */
export function montoEsperadoDesdeParadas(
  paradas: ReadonlyArray<{
    envio?: { pedidoVenta?: { total?: unknown } | null } | null
  }>,
): number | null {
  let sum = 0
  let any = false
  for (const parada of paradas) {
    const total = aNumeroONull(parada.envio?.pedidoVenta?.total)
    if (total == null) continue
    sum += total
    any = true
  }
  return any ? redondearArs(sum) : null
}

export function quitarRendicion(texto: string | null | undefined): string {
  if (!texto) return ""
  const start = texto.indexOf(MARCA_RENDICION_INICIO)
  const end = texto.indexOf(MARCA_RENDICION_FIN)
  if (start < 0 || end < start) return texto.trim()
  const antes = texto.slice(0, start)
  const despues = texto.slice(end + MARCA_RENDICION_FIN.length)
  return `${antes}${despues}`.replace(/\n{3,}/g, "\n\n").trim()
}

export function embeberRendicion(previo: string | null | undefined, payload: RendicionPersistida): string {
  const base = quitarRendicion(previo)
  const bloque = `${MARCA_RENDICION_INICIO}\n${JSON.stringify(payload)}\n${MARCA_RENDICION_FIN}`
  return base ? `${base}\n${bloque}` : bloque
}

export function leerRendicion(texto: string | null | undefined): RendicionPersistida | null {
  if (!texto) return null
  const start = texto.indexOf(MARCA_RENDICION_INICIO)
  const end = texto.indexOf(MARCA_RENDICION_FIN)
  if (start < 0 || end < start) return null
  try {
    const data = JSON.parse(texto.slice(start + MARCA_RENDICION_INICIO.length, end).trim()) as RendicionPersistida
    if (!data || data.estado !== "finalizada" || typeof data.hojaId !== "number") return null
    return data
  } catch {
    return null
  }
}

export function resultadoRendicion(data: RendicionPersistida): RendicionResultado {
  return {
    hojaId: data.hojaId,
    estado: "finalizada",
    totalRendido: data.totalRendido,
    montoEsperado: data.montoEsperado,
    diferencia: data.diferencia,
    tipo: data.tipo,
    rechazos: data.rechazos,
  }
}

class RendicionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404,
  ) {
    super(message)
  }
}

function anexarNota(previo: string | null | undefined, nota: string): string {
  const base = previo?.trim()
  return base ? `${base}\n${nota}` : nota
}

export type CerrarRendicionResult =
  | { ok: true; data: RendicionResultado }
  | { ok: false; status: 400 | 404; body: { error: string } }

export async function cerrarRendicionHoja(input: {
  empresaId: number
  hojaId: number
  body: RendicionHojaInput
}): Promise<CerrarRendicionResult> {
  const { empresaId, hojaId, body } = input
  const hoja = await prisma.hojaRuta.findFirst({
    where: { id: hojaId, ...whereEmpresa(empresaId) },
    include: {
      paradas: {
        include: {
          envio: { select: { pedidoVenta: { select: { total: true } } } },
        },
      },
    },
  })
  if (!hoja) return { ok: false, status: 404, body: { error: "Hoja de ruta no encontrada" } }

  const previa = leerRendicion(hoja.observaciones)
  if (hoja.estado === "finalizada" && previa) {
    return { ok: true, data: resultadoRendicion(previa) }
  }

  const idsParada = new Set(hoja.paradas.map((p) => p.id))
  for (const rechazo of body.rechazos) {
    if (!idsParada.has(rechazo.paradaId)) {
      return { ok: false, status: 400, body: { error: "Parada no pertenece a la hoja" } }
    }
  }

  let montoEsperado: number | null
  let montoEsperadoOrigen: RendicionPersistida["montoEsperadoOrigen"]
  if (body.montoEsperado != null) {
    montoEsperado = body.montoEsperado
    montoEsperadoOrigen = "body"
  } else {
    const calculado = montoEsperadoDesdeParadas(hoja.paradas)
    if (calculado != null) {
      montoEsperado = calculado
      montoEsperadoOrigen = "paradas"
    } else {
      // Sin monto en el body ni totales en paradas/envíos: no se inventa un esperado.
      montoEsperado = null
      montoEsperadoOrigen = "desconocido"
    }
  }

  const cierre = calcularCierreRendicion({
    efectivoRendido: body.efectivoRendido,
    cheques: body.cheques,
    transferencias: body.transferencias,
    montoEsperado,
  })

  const rechazos: RechazoRendicion[] = body.rechazos.map((r) => ({
    paradaId: r.paradaId,
    productoId: r.productoId,
    cantidad: r.cantidad,
    ...(r.motivo ? { motivo: r.motivo } : {}),
  }))

  try {
    const data = await prisma.$transaction(async (tx) => {
      const actual = await tx.hojaRuta.findFirst({
        where: { id: hojaId, ...whereEmpresa(empresaId) },
        include: { paradas: true },
      })
      if (!actual) throw new RendicionError("Hoja de ruta no encontrada", 404)

      const ya = leerRendicion(actual.observaciones)
      if (actual.estado === "finalizada" && ya) return resultadoRendicion(ya)

      for (const rechazo of body.rechazos) {
        if (!actual.paradas.some((p) => p.id === rechazo.paradaId)) {
          throw new RendicionError("Parada no pertenece a la hoja", 400)
        }
      }

      const porParada = new Map<number, RechazoRendicion[]>()
      for (const rechazo of rechazos) {
        const lista = porParada.get(rechazo.paradaId) ?? []
        lista.push(rechazo)
        porParada.set(rechazo.paradaId, lista)
      }

      for (const [paradaId, lista] of porParada) {
        const parada = actual.paradas.find((p) => p.id === paradaId)
        const notas: string[] = []
        for (const rechazo of lista) {
          const armado = aplicarRechazo({ ...rechazo, empresaId })
          if (!armado.ok) {
            notas.push(`Rechazo no aplicado (${armado.error})`)
            continue
          }
          const producto = await tx.producto.findFirst({
            where: { id: rechazo.productoId, empresaId },
            select: { id: true },
          })
          if (!producto) {
            notas.push(
              `Rechazo producto ${rechazo.productoId} x${rechazo.cantidad} sin movimiento: producto fuera de la empresa`,
            )
            continue
          }
          await tx.producto.update({
            where: { id: producto.id },
            data: { stock: { increment: armado.movimiento.cantidad } },
          })
          await tx.movimientoStock.create({ data: armado.movimiento })
          notas.push(
            `Reingreso producto ${rechazo.productoId} x${rechazo.cantidad}${rechazo.motivo ? ` (${rechazo.motivo})` : ""}`,
          )
        }
        await tx.paradaRuta.update({
          where: { id: paradaId },
          data: {
            estado: "no_entregado",
            motivoNoEntrega: (lista.map((r) => r.motivo).filter(Boolean).join(" | ") || "Rechazo en rendición").slice(0, 500),
            observaciones: anexarNota(parada?.observaciones, notas.join("\n")),
          },
        })
      }

      const payload: RendicionPersistida = {
        hojaId,
        estado: "finalizada",
        ...cierre,
        rechazos,
        efectivoRendido: body.efectivoRendido,
        cheques: body.cheques,
        transferencias: body.transferencias,
        cerradoEn: new Date().toISOString(),
        montoEsperadoOrigen,
        nota: NOTA_CHEQUES,
      }

      await tx.hojaRuta.update({
        where: { id: hojaId },
        data: {
          estado: "finalizada",
          observaciones: embeberRendicion(actual.observaciones, payload),
        },
      })
      return resultadoRendicion(payload)
    })
    return { ok: true, data }
  } catch (error) {
    if (error instanceof RendicionError) {
      return { ok: false, status: error.status, body: { error: error.message } }
    }
    throw error
  }
}
