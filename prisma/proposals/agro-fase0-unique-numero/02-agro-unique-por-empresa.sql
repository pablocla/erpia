-- Agro Fase 0 — PROPUESTA, NO APLICADA.
-- AgroContrato.numero y AgroLiquidacion.numero: @unique global → @@unique([empresaId, numero]).
-- Prerrequisito: 01-check-duplicados.sql sin filas en la sección 1 (agro_*).
-- Es "más permisivo" que el índice actual (global ⊂ por empresa), así que no puede fallar
-- por datos existentes; igual se corre en una transacción.

BEGIN;

DROP INDEX IF EXISTS "agro_contratos_numero_key";
DROP INDEX IF EXISTS "agro_liquidaciones_numero_key";

CREATE UNIQUE INDEX IF NOT EXISTS "agro_contratos_empresaId_numero_key"
  ON "agro_contratos" ("empresaId", "numero");
CREATE UNIQUE INDEX IF NOT EXISTS "agro_liquidaciones_empresaId_numero_key"
  ON "agro_liquidaciones" ("empresaId", "numero");

COMMIT;

-- Cambio de schema.prisma que acompaña (aplicar en el mismo PR que corra este SQL):
--   model AgroContrato    { numero String  ...  @@unique([empresaId, numero]) }
--   model AgroLiquidacion { numero String  ...  @@unique([empresaId, numero]) }
-- Rollback (sólo si no se emitieron números repetidos entre empresas):
--   DROP INDEX "agro_contratos_empresaId_numero_key"; CREATE UNIQUE INDEX "agro_contratos_numero_key" ON "agro_contratos"("numero");
--   DROP INDEX "agro_liquidaciones_empresaId_numero_key"; CREATE UNIQUE INDEX "agro_liquidaciones_numero_key" ON "agro_liquidaciones"("numero");
