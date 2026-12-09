/**
 * Numeración de Recibo y OrdenPago por empresa, sin cambios de schema.
 *
 * `Recibo.numero` y `OrdenPago.numero` son @unique GLOBAL y no tienen empresaId, así que el
 * número visible incluye la empresa: `REC-E{empresaId}-000001`, `OP-E{empresaId}-000001`.
 * Cada empresa tiene su correlativo (secuencia atómica) y el número es único global por construcción
 * (dos empresas jamás generan la misma cadena) → sin P2002 entre empresas ni en concurrencia.
 *
 * Formatos previos (siguen siendo válidos y no se tocan): `REC-000123` / `OP-000123` (id global + 1),
 * `00000123` (cuentas-service). Al crear la secuencia de una empresa, el máximo de esos formatos
 * sirve de piso para que el correlativo nunca retroceda.
 */
import type { PrismaClient } from "@prisma/client"
import { siguienteNumeroEmpresa, type SecuenciaDb } from "@/lib/numeracion/secuencia-empresa"

export type DocPrefijo = "REC" | "OP"

export function formatearNumeroDoc(prefijo: DocPrefijo, empresaId: number, seq: number): string {
  return `${prefijo}-E${empresaId}-${String(seq).padStart(6, "0")}`
}

/** Correlativo de "REC-E3-000012", "REC-000123" (legacy) o "00000123" (legacy cuentas). 0 si no aplica. */
export function parsearSecuenciaDoc(numero: string | null | undefined, prefijo: DocPrefijo): number {
  if (!numero) return 0
  const m = new RegExp(`^(?:${prefijo}-(?:E\\d+-)?)?(\\d+)$`).exec(numero)
  return m ? Number(m[1]) : 0
}

const maxDe = (rows: Array<{ numero: string }> | null | undefined, prefijo: DocPrefijo) =>
  (rows ?? []).reduce((max, r) => Math.max(max, parsearSecuenciaDoc(r.numero, prefijo)), 0)

export async function siguienteNumeroRecibo(
  db: SecuenciaDb & { recibo: PrismaClient["recibo"] },
  empresaId: number,
): Promise<string> {
  const seq = await siguienteNumeroEmpresa(db, {
    empresaId,
    clave: "seq:recibo",
    descripcion: "Correlativo de recibos de cobranza",
    pisoSoloAlCrear: true,
    maxActual: async () =>
      maxDe(await db.recibo.findMany({ where: { cliente: { empresaId } }, select: { numero: true } }), "REC"),
  })
  return formatearNumeroDoc("REC", empresaId, seq)
}

export async function siguienteNumeroOrdenPago(
  db: SecuenciaDb & { ordenPago: PrismaClient["ordenPago"] },
  empresaId: number,
): Promise<string> {
  const seq = await siguienteNumeroEmpresa(db, {
    empresaId,
    clave: "seq:orden_pago",
    descripcion: "Correlativo de órdenes de pago",
    pisoSoloAlCrear: true,
    maxActual: async () =>
      maxDe(await db.ordenPago.findMany({ where: { proveedor: { empresaId } }, select: { numero: true } }), "OP"),
  })
  return formatearNumeroDoc("OP", empresaId, seq)
}
