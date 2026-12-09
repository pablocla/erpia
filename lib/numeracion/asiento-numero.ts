/**
 * Número de asiento contable por empresa — UNA sola secuencia compartida.
 *
 * Todos los generadores de asientos (asiento-service, cobros, pagos, activo fijo, plantillas,
 * conciliación, transferencias, cheques, cierre de ejercicio, inflación, cierre mensual) deben usar
 * `siguienteNumeroAsiento(tx, empresaId)` DENTRO de la misma transacción que crea el asiento:
 *  - la fila de secuencia (ParametroFiscal `seq:asiento`) se bloquea hasta el commit → sin repetidos;
 *  - si la transacción falla, el incremento se revierte → sin huecos;
 *  - el máximo existente de la empresa actúa de piso (continuidad y convivencia con datos previos).
 */
import type { PrismaClient } from "@prisma/client"
import { siguienteNumeroEmpresa, type SecuenciaDb } from "@/lib/numeracion/secuencia-empresa"

export const CLAVE_SEQ_ASIENTO = "seq:asiento"

export type AsientoNumeroDb = SecuenciaDb & { asientoContable: PrismaClient["asientoContable"] }

export async function siguienteNumeroAsiento(db: AsientoNumeroDb, empresaId: number): Promise<number> {
  return siguienteNumeroEmpresa(db, {
    empresaId,
    clave: CLAVE_SEQ_ASIENTO,
    descripcion: "Correlativo de asientos contables",
    maxActual: async () => {
      const ultimo = await db.asientoContable.findFirst({
        where: { empresaId },
        orderBy: { numero: "desc" },
        select: { numero: true },
      })
      return ultimo?.numero ?? 0
    },
  })
}
