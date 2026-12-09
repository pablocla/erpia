-- Agro Fase 0 — PROPUESTA (opción B), NO APLICADA. Requiere PR de código en el mismo deploy.
-- Recibo y OrdenPago NO tienen empresaId (la empresa sale de cliente / proveedor), por lo que
-- no se puede declarar @@unique([empresaId, numero]) sin agregar la columna.
--
-- ORDEN OBLIGATORIO:
--   1. Deploy de código que setee empresaId en TODOS los create de recibo / ordenPago:
--        lib/cobros/cobros-service.ts, lib/pagos/pagos-service.ts, lib/fiado/fiado-service.ts,
--        lib/cc-cp/cuentas-service.ts  (y numeración por empresa con secuencia atómica).
--      Mientras tanto la columna queda NULLABLE (paso A) para no romper inserts.
--   2. Paso A + backfill. 3. Verificar 0 NULL. 4. Paso B.

-- Paso A: columna nullable + backfill
BEGIN;
ALTER TABLE "recibos"      ADD COLUMN IF NOT EXISTS "empresaId" INTEGER;
ALTER TABLE "ordenes_pago" ADD COLUMN IF NOT EXISTS "empresaId" INTEGER;

UPDATE "recibos" r SET "empresaId" = c."empresaId"
FROM "clientes" c WHERE c.id = r."clienteId" AND r."empresaId" IS NULL;

UPDATE "ordenes_pago" o SET "empresaId" = p."empresaId"
FROM "proveedores" p WHERE p.id = o."proveedorId" AND o."empresaId" IS NULL;
COMMIT;

-- Verificación (debe dar 0 y 0):
-- SELECT COUNT(*) FROM "recibos" WHERE "empresaId" IS NULL;
-- SELECT COUNT(*) FROM "ordenes_pago" WHERE "empresaId" IS NULL;

-- Paso B: NOT NULL, FK y unique por empresa
BEGIN;
ALTER TABLE "recibos"      ALTER COLUMN "empresaId" SET NOT NULL;
ALTER TABLE "ordenes_pago" ALTER COLUMN "empresaId" SET NOT NULL;

ALTER TABLE "recibos" ADD CONSTRAINT "recibos_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ordenes_pago" ADD CONSTRAINT "ordenes_pago_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

DROP INDEX IF EXISTS "recibos_numero_key";
DROP INDEX IF EXISTS "ordenes_pago_numero_key";
CREATE UNIQUE INDEX "recibos_empresaId_numero_key"      ON "recibos" ("empresaId", "numero");
CREATE UNIQUE INDEX "ordenes_pago_empresaId_numero_key" ON "ordenes_pago" ("empresaId", "numero");
COMMIT;

-- schema.prisma que acompaña:
--   model Recibo    { numero String  empresaId Int  empresa Empresa @relation(...)  @@unique([empresaId, numero]) }
--   model OrdenPago { numero String  empresaId Int  empresa Empresa @relation(...)  @@unique([empresaId, numero]) }
