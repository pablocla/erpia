/**
 * Membresías Service — Subscription / membership management
 */

import { prisma } from "@/lib/prisma"
import { resolverCajaVenta } from "@/lib/caja/caja-seleccion"

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100
}

/** Fecha de calendario en Argentina (YYYY-MM-DD). `@db.Date` se lee por sus partes UTC. */
export function diaCalendario(value: Date | string): string {
  const d = new Date(value)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  const day = String(d.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function hoyArgentina(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" })
}

/** Clave del período que se está cobrando: la fecha de vencimiento vigente. */
export function periodoCuota(fechaFin: Date | string): string {
  const d = new Date(fechaFin)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  const day = String(d.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function refCuota(membresiaId: number, fechaFin: Date | string): string {
  return `MEMBRESIA_${membresiaId}|${periodoCuota(fechaFin)}`
}

/**
 * Saldo de la cuota vigente.
 * Si la fecha de fin es futura y no hay pagos parciales, el período ya está pago:
 * el cobro anterior extendió la fecha y no se vuelve a exigir.
 */
export function vistaCuota(input: {
  estado: string
  fechaFin: Date | string
  precio: number
  pagado: number
}): { estado: string; saldoDeuda: number } {
  if (input.estado === "cancelada" || input.estado === "suspendida") {
    return { estado: input.estado, saldoDeuda: 0 }
  }
  const precio = round2(input.precio)
  const pagado = round2(input.pagado)
  const saldo = round2(Math.max(0, precio - pagado))
  if (pagado > 0 && saldo > 0) return { estado: "parcial", saldoDeuda: saldo }
  if (saldo <= 0) return { estado: "activa", saldoDeuda: 0 }

  const fin = diaCalendario(input.fechaFin)
  const hoy = hoyArgentina()
  if (fin > hoy) return { estado: "activa", saldoDeuda: 0 }
  if (fin === hoy) return { estado: "por_vencer", saldoDeuda: saldo }
  return { estado: "vencida", saldoDeuda: saldo }
}

export class MembresiaCobroError extends Error {
  readonly status: number
  readonly codigo: string

  constructor(message: string, status: number, codigo: string) {
    super(message)
    this.name = "MembresiaCobroError"
    this.status = status
    this.codigo = codigo
  }
}

function medioCaja(medio: string): string {
  if (medio === "transferencia") return "transferencia"
  if (medio === "efectivo") return "efectivo"
  return "efectivo"
}

export class MembresiasService {
  async listarPlanes(empresaId: number) {
    return prisma.planMembresia.findMany({
      where: { empresaId, activo: true },
      include: { _count: { select: { membresias: true } } },
      orderBy: { precio: "asc" },
    })
  }

  async crearPlan(empresaId: number, data: {
    nombre: string
    descripcion?: string
    precio: number
    periodicidad?: string
    duracionDias?: number
  }) {
    return prisma.planMembresia.create({
      data: {
        nombre: data.nombre,
        descripcion: data.descripcion,
        precio: data.precio,
        periodicidad: data.periodicidad ?? "mensual",
        duracionDias: data.duracionDias ?? 30,
        empresaId,
      },
    })
  }

  async listarMembresias(empresaId: number, filters: {
    estado?: string
    clienteId?: number
    planId?: number
  } = {}) {
    const where: Record<string, unknown> = { plan: { empresaId } }
    if (filters.estado) where.estado = filters.estado
    if (filters.clienteId) where.clienteId = filters.clienteId
    if (filters.planId) where.planId = filters.planId

    return prisma.membresia.findMany({
      where,
      include: {
        plan: { select: { id: true, nombre: true, precio: true, periodicidad: true } },
        cliente: { select: { id: true, nombre: true, email: true, telefono: true } },
      },
      orderBy: { fechaInicio: "desc" },
    })
  }

  async crearMembresia(empresaId: number, data: {
    planId: number
    clienteId: number
    fechaInicio: string
  }) {
    const plan = await prisma.planMembresia.findFirst({
      where: { id: data.planId, empresaId },
    })
    if (!plan) throw new Error("PLAN_NO_ENCONTRADO")

    const cliente = await prisma.cliente.findFirst({
      where: { id: data.clienteId, empresaId },
      select: { id: true },
    })
    if (!cliente) throw new Error("CLIENTE_NO_ENCONTRADO")

    const fechaInicio = new Date(data.fechaInicio)
    const fechaFin = new Date(fechaInicio)
    fechaFin.setDate(fechaFin.getDate() + plan.duracionDias)

    return prisma.membresia.create({
      data: {
        planId: data.planId,
        clienteId: data.clienteId,
        fechaInicio,
        fechaFin,
        estado: "activa",
      },
      include: { plan: true, cliente: { select: { id: true, nombre: true } } },
    })
  }

  async renovarMembresia(empresaId: number, membresiaId: number) {
    const membresia = await prisma.membresia.findFirst({
      where: { id: membresiaId, plan: { empresaId }, cliente: { empresaId } },
      include: { plan: true },
    })
    if (!membresia) throw new Error("MEMBRESIA_NO_ENCONTRADA")

    const nuevaFechaInicio = new Date(membresia.fechaFin)
    const nuevaFechaFin = new Date(nuevaFechaInicio)
    nuevaFechaFin.setDate(nuevaFechaFin.getDate() + membresia.plan.duracionDias)

    // Extend existing membership
    return prisma.membresia.update({
      where: { id: membresiaId },
      data: {
        fechaFin: nuevaFechaFin,
        estado: "activa",
      },
    })
  }

  async suspenderMembresia(empresaId: number, membresiaId: number) {
    const existing = await prisma.membresia.findFirst({
      where: { id: membresiaId, plan: { empresaId }, cliente: { empresaId } },
      select: { id: true },
    })
    if (!existing) throw new Error("MEMBRESIA_NO_ENCONTRADA")
    return prisma.membresia.update({
      where: { id: existing.id },
      data: { estado: "suspendida" },
    })
  }

  async cancelarMembresia(empresaId: number, membresiaId: number) {
    const existing = await prisma.membresia.findFirst({
      where: { id: membresiaId, plan: { empresaId }, cliente: { empresaId } },
      select: { id: true },
    })
    if (!existing) throw new Error("MEMBRESIA_NO_ENCONTRADA")
    return prisma.membresia.update({
      where: { id: existing.id },
      data: { estado: "cancelada" },
    })
  }

  async conSaldos<T extends {
    id: number
    estado: string
    fechaFin: Date | string
    plan: { precio: unknown }
  }>(empresaId: number, rows: T[]): Promise<Array<T & { saldoDeuda: number }>> {
    if (rows.length === 0) return []
    const refs = rows.map((row) => refCuota(row.id, row.fechaFin))
    const movs = await prisma.movimientoCaja.findMany({
      where: { referencia: { in: refs }, caja: { empresaId } },
      select: { referencia: true, monto: true },
    })
    const pagado = new Map<string, number>()
    for (const mov of movs) {
      if (!mov.referencia) continue
      pagado.set(mov.referencia, round2((pagado.get(mov.referencia) ?? 0) + Number(mov.monto)))
    }
    return rows.map((row) => {
      const view = vistaCuota({
        estado: row.estado,
        fechaFin: row.fechaFin,
        precio: Number(row.plan.precio),
        pagado: pagado.get(refCuota(row.id, row.fechaFin)) ?? 0,
      })
      return { ...row, estado: view.estado, saldoDeuda: view.saldoDeuda }
    })
  }

  /**
   * Cobra la cuota en la caja abierta. Pago total renueva el vencimiento.
   * Pago parcial deja la membresía en "parcial" y no mueve la fecha.
   */
  async cobrarCuota(
    empresaId: number,
    membresiaId: number,
    input: { monto: number; medio: string },
  ) {
    const membresia = await prisma.membresia.findFirst({
      where: { id: membresiaId, plan: { empresaId }, cliente: { empresaId } },
      include: {
        plan: { select: { id: true, nombre: true, precio: true, duracionDias: true } },
        cliente: { select: { id: true, nombre: true } },
      },
    })
    if (!membresia) {
      throw new MembresiaCobroError("Membresía no encontrada", 404, "MEMBRESIA_NO_ENCONTRADA")
    }
    if (membresia.estado === "cancelada" || membresia.estado === "suspendida") {
      throw new MembresiaCobroError("Esta membresía no se puede cobrar", 409, "MEMBRESIA_NO_COBRABLE")
    }

    const precio = round2(Number(membresia.plan.precio))
    const referencia = refCuota(membresia.id, membresia.fechaFin)
    const previos = await prisma.movimientoCaja.findMany({
      where: { referencia, caja: { empresaId } },
      select: { monto: true },
    })
    const pagado = round2(previos.reduce((sum, mov) => sum + Number(mov.monto), 0))
    const vista = vistaCuota({
      estado: membresia.estado,
      fechaFin: membresia.fechaFin,
      precio,
      pagado,
    })
    if (vista.saldoDeuda <= 0) {
      throw new MembresiaCobroError("La cuota ya está al día", 409, "CUOTA_AL_DIA")
    }

    const monto = round2(input.monto)
    if (monto <= 0) {
      throw new MembresiaCobroError("El monto tiene que ser mayor a cero", 400, "MONTO_INVALIDO")
    }
    if (monto - vista.saldoDeuda > 0.009) {
      throw new MembresiaCobroError("El monto supera el saldo de la cuota", 400, "MONTO_SUPERA_SALDO")
    }

    const caja = await resolverCajaVenta(empresaId)
    if (!caja.ok) {
      throw new MembresiaCobroError(caja.error, caja.status, caja.codigo)
    }

    const cubre = round2(pagado + monto) + 0.009 >= precio
    const fin = diaCalendario(membresia.fechaFin)
    const hoy = hoyArgentina()
    const base = fin > hoy ? fin : hoy
    const nuevaFin = new Date(`${base}T00:00:00.000Z`)
    nuevaFin.setUTCDate(nuevaFin.getUTCDate() + membresia.plan.duracionDias)

    const result = await prisma.$transaction(async (tx) => {
      const mov = await tx.movimientoCaja.create({
        data: {
          cajaId: caja.cajaId,
          tipo: "ingreso",
          concepto: `Cuota ${membresia.plan.nombre} — ${membresia.cliente.nombre}`.slice(0, 180),
          monto,
          medioPago: medioCaja(input.medio),
          referencia,
        },
      })
      const actualizada = await tx.membresia.update({
        where: { id: membresia.id },
        data: cubre
          ? { estado: "activa", fechaFin: nuevaFin }
          : { estado: "parcial" },
        include: {
          plan: { select: { id: true, nombre: true, precio: true, periodicidad: true } },
          cliente: { select: { id: true, nombre: true, telefono: true } },
        },
      })
      return { mov, actualizada }
    })

    const saldoDespues = cubre ? 0 : round2(vista.saldoDeuda - monto)
    return {
      membresia: { ...result.actualizada, saldoDeuda: saldoDespues, estado: cubre ? "activa" : "parcial" },
      movimientoId: result.mov.id,
      alDia: cubre,
      saldoDeuda: saldoDespues,
    }
  }

  async verificarVencidas(empresaId: number) {
    const hoy = new Date()
    return prisma.membresia.updateMany({
      where: {
        plan: { empresaId },
        estado: "activa",
        fechaFin: { lt: hoy },
      },
      data: { estado: "vencida" },
    })
  }

  async resumen(empresaId: number) {
    const [activas, vencidas, canceladas, planes] = await Promise.all([
      prisma.membresia.count({ where: { plan: { empresaId }, estado: "activa" } }),
      prisma.membresia.count({ where: { plan: { empresaId }, estado: "vencida" } }),
      prisma.membresia.count({ where: { plan: { empresaId }, estado: "cancelada" } }),
      prisma.planMembresia.count({ where: { empresaId, activo: true } }),
    ])

    return { activas, vencidas, canceladas, totalPlanes: planes }
  }
}

export const membresiasService = new MembresiasService()
