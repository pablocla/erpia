/**
 * Secuencias atómicas por empresa — sin schema nuevo (Agro Fase 0, extendida en fix/numeracion-atomica).
 *
 * Persiste el último número emitido en `ParametroFiscal`
 * (@@unique([empresaId, clave, pais]) con pais = "AR", categoria = "secuencia").
 *
 * Garantías (Postgres, READ COMMITTED):
 *  - `updateMany ... valor = valor + 1` toma el lock de la fila hasta el fin de la
 *    transacción: dos transacciones concurrentes de la misma empresa/clave se
 *    serializan y nunca leen el mismo valor.
 *  - El alta inicial usa `createMany({ skipDuplicates })` (INSERT ... ON CONFLICT DO
 *    NOTHING): si otra transacción la creó en paralelo no se aborta la transacción,
 *    se reintenta por el camino del UPDATE.
 *  - `maxActual()` actúa como piso: si existen documentos emitidos por otro camino
 *    (datos previos o código legacy con findFirst+1) la secuencia salta por encima
 *    y nunca repite un número existente.
 *
 * Usar SIEMPRE dentro de la misma `$transaction` que crea el documento: si la
 * transacción falla, el incremento también se revierte (sin huecos).
 */
import type { PrismaClient } from "@prisma/client"

export const SECUENCIA_PAIS = "AR"
export const SECUENCIA_CATEGORIA = "secuencia"

export type SecuenciaDb = { parametroFiscal: PrismaClient["parametroFiscal"] }

export interface SecuenciaOpts {
  empresaId: number
  /** Clave estable, p. ej. "seq:asiento", "seq:agro_contrato:2026" */
  clave: string
  /** Mayor número ya emitido para la empresa (piso de la secuencia). */
  maxActual: () => Promise<number>
  descripcion?: string
  /**
   * true → `maxActual` sólo se usa como piso al CREAR la secuencia (primera vez por empresa/clave).
   * Para documentos cuyo formato incluye la empresa y es único global (REC-E1-000001) no hace falta
   * volver a consultar el máximo en cada emisión.
   */
  pisoSoloAlCrear?: boolean
}

const MAX_INTENTOS = 3

export async function siguienteNumeroEmpresa(db: SecuenciaDb, opts: SecuenciaOpts): Promise<number> {
  const { empresaId, clave } = opts
  if (!Number.isInteger(empresaId) || empresaId <= 0) throw new Error("empresaId inválido para secuencia")
  const where = { empresaId, clave, pais: SECUENCIA_PAIS }

  for (let intento = 0; intento < MAX_INTENTOS; intento++) {
    let valor: number | null = null

    // 1) Camino normal: incremento atómico (toma el lock de la fila)
    const upd = await db.parametroFiscal.updateMany({ where, data: { valor: { increment: 1 } } })
    if (upd && upd.count > 0) {
      const row = await db.parametroFiscal.findFirst({ where, select: { valor: true } })
      if (row) valor = Math.trunc(Number(row.valor))
    }

    // 2) Primera vez para esta empresa/clave: alta con piso = máximo existente
    if (valor === null) {
      const base = Math.max(0, Math.trunc(Number(await opts.maxActual()) || 0))
      const ins = await db.parametroFiscal.createMany({
        data: [{
          ...where,
          valor: base + 1,
          categoria: SECUENCIA_CATEGORIA,
          descripcion: opts.descripcion ?? `Secuencia interna ${clave}`,
          activo: true,
        }],
        skipDuplicates: true,
      })
      if (ins && ins.count === 0) continue // otra transacción la creó: volver al UPDATE
      return base + 1
    }

    // 3) Piso: nunca repetir un número emitido por otro camino
    if (opts.pisoSoloAlCrear) return valor
    const max = Math.trunc(Number(await opts.maxActual()) || 0)
    if (valor <= max) {
      valor = max + 1
      await db.parametroFiscal.updateMany({ where, data: { valor } })
    }
    return valor
  }
  throw new Error(`No se pudo obtener el próximo número de ${clave}`)
}
