/**
 * Estados Financieros — Balance General y Estado de Resultados
 *
 * Genera EECC a partir de los movimientos contables y el plan de cuentas.
 * Clasificación basada en CuentaContable.tipo: activo | pasivo | patrimonio | ingreso | egreso
 */

import { prisma } from "@/lib/prisma"
import { extraerCodigoCuenta } from "@/lib/contabilidad/movimiento-builder"
import {
  armarBalanceGeneral,
  armarEstadoResultados,
  type BalanceGeneral,
  type EstadoResultados,
  type MovimientoClasificable,
} from "@/lib/contabilidad/armar-estados"

export type { BalanceGeneral, EstadoResultados }

export class EstadosFinancierosService {
  /**
   * Balance General (Estado de Situación Patrimonial)
   * Activo = Pasivo + Patrimonio Neto + Resultado del Ejercicio
   */
  async generarBalanceGeneral(fechaCorte: Date, empresaId: number): Promise<BalanceGeneral> {
    const movimientos = await this.cargarMovimientos(empresaId, { lte: fechaCorte })
    return armarBalanceGeneral(movimientos, fechaCorte)
  }

  /**
   * Estado de Resultados (P&L) — Ingresos vs Egresos en un período
   */
  async generarEstadoResultados(fechaDesde: Date, fechaHasta: Date, empresaId: number): Promise<EstadoResultados> {
    const movimientos = await this.cargarMovimientos(empresaId, { gte: fechaDesde, lte: fechaHasta })
    return armarEstadoResultados(movimientos, fechaDesde, fechaHasta)
  }

  private async cargarMovimientos(
    empresaId: number,
    fecha: { gte?: Date; lte?: Date },
  ): Promise<MovimientoClasificable[]> {
    const movimientos = await prisma.movimientoContable.findMany({
      where: { asiento: { fecha, empresaId } },
      include: {
        cuentaContable: { select: { codigo: true, nombre: true, tipo: true, categoria: true } },
      },
    })

    const cuentas = await prisma.cuentaContable.findMany({
      where: { empresaId, activo: true },
      select: { codigo: true, nombre: true, tipo: true, categoria: true },
    })
    const porCodigo = new Map(cuentas.map((c) => [c.codigo, c]))

    return movimientos.map((m) => {
      const porLabel = porCodigo.get(extraerCodigoCuenta(m.cuenta))
      return {
        cuenta: m.cuenta,
        debe: Number(m.debe),
        haber: Number(m.haber),
        cuentaContable: m.cuentaContable ?? porLabel ?? null,
      }
    })
  }

  /**
   * Cierre de ejercicio — Genera asiento de refundición
   * Debita cuentas de ingreso (las cierra) y acredita cuentas de egreso (las cierra)
   * El neto va a Resultados del Ejercicio (patrimonio)
   */
  async cerrarEjercicio(ejercicioId: number, empresaId: number): Promise<{ asientoId: number }> {
    const ejercicio = await prisma.ejercicioContable.findUnique({
      where: { id: ejercicioId },
    })
    if (!ejercicio || ejercicio.empresaId !== empresaId) throw new Error("Ejercicio no encontrado")
    if (ejercicio.estado === "cerrado") throw new Error("El ejercicio ya está cerrado")

    // Get P&L for the exercise period
    const inicio = new Date(ejercicio.fechaInicio)
    inicio.setHours(0, 0, 0, 0)
    const fin = new Date(ejercicio.fechaFin)
    fin.setHours(23, 59, 59, 999)
    const eerr = await this.generarEstadoResultados(inicio, fin, empresaId)

    // Build refundición movements
    const movimientos: { cuenta: string; debe: number; haber: number }[] = []

    const etiqueta = (codigo: string, nombre: string) => (nombre && nombre !== codigo ? `${codigo} ${nombre}` : codigo)

    for (const ingreso of eerr.ingresos.detalle) {
      const cuenta = etiqueta(ingreso.codigo, ingreso.nombre)
      if (ingreso.saldo > 0) movimientos.push({ cuenta, debe: ingreso.saldo, haber: 0 })
      else if (ingreso.saldo < 0) movimientos.push({ cuenta, debe: 0, haber: Math.abs(ingreso.saldo) })
    }

    for (const egreso of eerr.egresos.detalle) {
      const cuenta = etiqueta(egreso.codigo, egreso.nombre)
      if (egreso.saldo > 0) movimientos.push({ cuenta, debe: 0, haber: egreso.saldo })
      else if (egreso.saldo < 0) movimientos.push({ cuenta, debe: Math.abs(egreso.saldo), haber: 0 })
    }

    const ctaResultado = "3.3 Resultados del ejercicio"
    if (eerr.resultadoNeto > 0) {
      movimientos.push({ cuenta: ctaResultado, debe: 0, haber: eerr.resultadoNeto })
    } else if (eerr.resultadoNeto < 0) {
      movimientos.push({ cuenta: ctaResultado, debe: Math.abs(eerr.resultadoNeto), haber: 0 })
    }

    if (movimientos.length === 0) throw new Error("No hay movimientos de resultado para cerrar")

    const asiento = await prisma.$transaction(async (tx) => {
      const ultimo = await tx.asientoContable.findFirst({
        where: { empresaId },
        orderBy: { numero: "desc" },
      })
      const numero = (ultimo?.numero ?? 0) + 1

      const created = await tx.asientoContable.create({
        data: {
          fecha: ejercicio.fechaFin,
          numero,
          descripcion: `Cierre de Ejercicio — ${ejercicio.nombre}`,
          tipo: "cierre",
          empresaId,
          movimientos: { create: movimientos },
        },
      })

      await tx.ejercicioContable.update({
        where: { id: ejercicioId },
        data: {
          estado: "cerrado",
          asientoCierreId: created.id,
          fechaCierre: new Date(),
        },
      })

      return created
    })

    return { asientoId: asiento.id }
  }
}

export const estadosFinancierosService = new EstadosFinancierosService()
