import { resolverTipoCuenta, type TipoCuenta } from "@/lib/contabilidad/clasificar-cuenta"

export interface MovimientoClasificable {
  cuenta: string
  debe: number
  haber: number
  cuentaContable?: {
    codigo: string
    nombre: string
    tipo: string
    categoria: string
  } | null
}

export interface LineaEstado {
  codigo: string
  nombre: string
  categoria: string
  tipo: TipoCuenta
  /** Positivo = saldo del lado natural de la cuenta. Negativo = saldo contrario. */
  saldo: number
}

export interface LadoEstado {
  total: number
  detalle: LineaEstado[]
}

export interface BalanceGeneral {
  fechaCorte: Date
  activo: LadoEstado
  pasivo: LadoEstado
  patrimonioNeto: LadoEstado
  resultadoEjercicio: number
  cuadra: boolean
}

export interface EstadoResultados {
  fechaDesde: Date
  fechaHasta: Date
  ingresos: LadoEstado
  egresos: LadoEstado
  resultadoBruto: number
  resultadoNeto: number
}

interface Acumulado {
  codigo: string
  nombre: string
  categoria: string
  tipo: TipoCuenta
  debe: number
  haber: number
}

function acumular(movimientos: MovimientoClasificable[]): Acumulado[] {
  const map = new Map<string, Acumulado>()
  for (const m of movimientos) {
    const plan = m.cuentaContable
    const { codigo, tipo } = resolverTipoCuenta({
      label: m.cuenta,
      tipoPlan: plan?.tipo,
      codigoPlan: plan?.codigo,
    })
    const prev = map.get(codigo) ?? {
      codigo,
      nombre: plan?.nombre ?? m.cuenta,
      categoria: plan?.categoria ?? "",
      tipo,
      debe: 0,
      haber: 0,
    }
    prev.debe += m.debe
    prev.haber += m.haber
    if (plan?.nombre) prev.nombre = plan.nombre
    map.set(codigo, prev)
  }
  return [...map.values()].sort((a, b) => a.codigo.localeCompare(b.codigo))
}

function lado(items: Acumulado[], saldoDe: (a: Acumulado) => number): LadoEstado {
  const detalle: LineaEstado[] = []
  for (const item of items) {
    const saldo = saldoDe(item)
    if (Math.abs(saldo) < 0.01) continue
    detalle.push({
      codigo: item.codigo,
      nombre: item.nombre,
      categoria: item.categoria,
      tipo: item.tipo,
      saldo,
    })
  }
  const total = detalle.reduce((s, l) => s + l.saldo, 0)
  return { total, detalle }
}

export function armarBalanceGeneral(movimientos: MovimientoClasificable[], fechaCorte: Date): BalanceGeneral {
  const todos = acumular(movimientos)
  const activo = lado(todos.filter((a) => a.tipo === "activo"), (a) => a.debe - a.haber)
  const pasivo = lado(todos.filter((a) => a.tipo === "pasivo"), (a) => a.haber - a.debe)
  const patrimonioNeto = lado(todos.filter((a) => a.tipo === "patrimonio"), (a) => a.haber - a.debe)
  const ingresos = lado(todos.filter((a) => a.tipo === "ingreso"), (a) => a.haber - a.debe)
  const egresos = lado(todos.filter((a) => a.tipo === "egreso"), (a) => a.debe - a.haber)
  const resultadoEjercicio = ingresos.total - egresos.total
  const cuadra = Math.abs(activo.total - (pasivo.total + patrimonioNeto.total + resultadoEjercicio)) < 0.05

  return { fechaCorte, activo, pasivo, patrimonioNeto, resultadoEjercicio, cuadra }
}

export function armarEstadoResultados(
  movimientos: MovimientoClasificable[],
  fechaDesde: Date,
  fechaHasta: Date,
): EstadoResultados {
  const todos = acumular(movimientos)
  const ingresos = lado(todos.filter((a) => a.tipo === "ingreso"), (a) => a.haber - a.debe)
  const egresos = lado(todos.filter((a) => a.tipo === "egreso"), (a) => a.debe - a.haber)
  const resultadoNeto = ingresos.total - egresos.total
  return {
    fechaDesde,
    fechaHasta,
    ingresos,
    egresos,
    resultadoBruto: resultadoNeto,
    resultadoNeto,
  }
}
