/**
 * Reglas puras de preventa. Sin Prisma.
 * Cliente.limiteCredito 0 (o null) = sin tope propio, como dice el schema.
 */

const ESTADOS_DEUDA_ABIERTA = new Set(["pendiente", "parcial", "vencida"])

export type NivelCredito = "sin_limite" | "ok" | "alerta" | "bloqueado"

export interface EvaluacionLimiteCredito {
  permitido: boolean
  nivel: NivelCredito
  motivo?: string
  deuda?: number
  pedido?: number
  tope?: number
  disponible?: number
}

export function redondearArs(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function aCentavos(n: number): number {
  return Math.round((n + Number.EPSILON) * 100)
}

/** Suma saldos de cuentas abiertas. Ignora pagada e incobrable. */
export function sumarDeudaAbierta(cuentas: { saldo: number; estado: string }[]): number {
  const centavos = cuentas.reduce((acc, cuenta) => {
    if (!ESTADOS_DEUDA_ABIERTA.has(cuenta.estado)) return acc
    const saldo = Number(cuenta.saldo)
    if (!Number.isFinite(saldo)) return acc
    return acc + aCentavos(saldo)
  }, 0)
  return centavos / 100
}

/**
 * Tope: limiteCredito si es > 0.
 * Si es 0 o null y limiteDefault > 0, ese default es el tope.
 * Sin tope no bloquea. Supera el tope bloquea. Supera el 80% avisa y deja pasar.
 * Igual al tope o igual al 80% no bloquea ni alerta (la comparación es estricta).
 */
export function evaluarLimiteCredito(input: {
  limiteCredito: number | null | undefined
  deudaAbierta: number
  montoPedido: number
  limiteDefault?: number | null
}): EvaluacionLimiteCredito {
  const propio = input.limiteCredito == null ? null : Number(input.limiteCredito)
  const fallback = input.limiteDefault == null ? null : Number(input.limiteDefault)

  let tope: number | null = null
  if (propio != null && Number.isFinite(propio) && propio > 0) {
    tope = propio
  } else if ((propio == null || propio === 0) && fallback != null && Number.isFinite(fallback) && fallback > 0) {
    tope = fallback
  }

  if (tope == null) {
    return { permitido: true, nivel: "sin_limite" }
  }

  const deuda = redondearArs(Number.isFinite(input.deudaAbierta) ? input.deudaAbierta : 0)
  const pedido = redondearArs(Number.isFinite(input.montoPedido) ? input.montoPedido : 0)
  const topeR = redondearArs(tope)
  const disponible = redondearArs(topeR - deuda)
  const numeros = { deuda, pedido, tope: topeR, disponible }
  const usado = aCentavos(deuda) + aCentavos(pedido)
  const topeCents = aCentavos(topeR)
  const umbral = Math.round(topeCents * 0.8)

  if (usado > topeCents) {
    return {
      permitido: false,
      nivel: "bloqueado",
      motivo: "Supera el límite de crédito",
      ...numeros,
    }
  }

  if (usado > umbral) {
    return {
      permitido: true,
      nivel: "alerta",
      motivo: "Supera el 80% del límite de crédito",
      ...numeros,
    }
  }

  return { permitido: true, nivel: "ok", ...numeros }
}

/**
 * Si hay precio de lista del cliente, ese manda (aunque el catálogo diga otra cosa).
 * Después se aplica descuentoPct del cliente. Nunca devuelve negativo.
 */
export function precioDeLista(input: {
  precioBase?: number | null
  precioLista?: number | null
  descuentoPct?: number | null
}): number {
  const tieneLista = input.precioLista != null && Number.isFinite(Number(input.precioLista))
  const bruto = tieneLista ? Number(input.precioLista) : Number(input.precioBase ?? 0)
  const base = Number.isFinite(bruto) ? bruto : 0
  let desc = Number(input.descuentoPct ?? 0)
  if (!Number.isFinite(desc) || desc < 0) desc = 0
  if (desc > 100) desc = 100
  return Math.max(0, redondearArs(base * (1 - desc / 100)))
}
