-- GB04 — PROPUESTA, NO APLICADA.
-- La rendición vive hoy en hojas_ruta.observaciones (bloque [[GB04_RENDICION]]).
-- No se insertan filas en cheques: fechaEmision y fechaVencimiento son NOT NULL
-- y el ciclo de vida del modelo cuelga de reciboId, que esta rendición no tiene.
-- MovimientoStock ya alcanza para el reingreso (tipo, cantidad, motivo, productoId,
-- depositoId nullable, empresaId nullable): no hace falta columna nueva de stock.

BEGIN;

CREATE TABLE IF NOT EXISTS "rendiciones_hoja_ruta" (
  "id" SERIAL PRIMARY KEY,
  "hojaRutaId" INTEGER NOT NULL UNIQUE REFERENCES "hojas_ruta"("id") ON DELETE CASCADE,
  "empresaId" INTEGER NOT NULL REFERENCES "empresas"("id"),
  "efectivoRendido" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  "montoEsperado" DECIMAL(18, 2),
  "totalRendido" DECIMAL(18, 2) NOT NULL,
  "diferencia" DECIMAL(18, 2),
  "tipo" TEXT NOT NULL,
  "cerradoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "rendicion_cheques" (
  "id" SERIAL PRIMARY KEY,
  "rendicionId" INTEGER NOT NULL REFERENCES "rendiciones_hoja_ruta"("id") ON DELETE CASCADE,
  "numero" TEXT NOT NULL,
  "banco" TEXT NOT NULL,
  "monto" DECIMAL(18, 2) NOT NULL,
  "fecha" DATE,
  "chequeId" INTEGER REFERENCES "cheques"("id")
);

CREATE TABLE IF NOT EXISTS "rendicion_transferencias" (
  "id" SERIAL PRIMARY KEY,
  "rendicionId" INTEGER NOT NULL REFERENCES "rendiciones_hoja_ruta"("id") ON DELETE CASCADE,
  "referencia" TEXT NOT NULL,
  "monto" DECIMAL(18, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS "rendicion_rechazos" (
  "id" SERIAL PRIMARY KEY,
  "rendicionId" INTEGER NOT NULL REFERENCES "rendiciones_hoja_ruta"("id") ON DELETE CASCADE,
  "paradaId" INTEGER NOT NULL REFERENCES "paradas_ruta"("id"),
  "productoId" INTEGER NOT NULL REFERENCES "productos"("id"),
  "cantidad" DOUBLE PRECISION NOT NULL,
  "motivo" TEXT,
  "movimientoStockId" INTEGER REFERENCES "movimientos_stock"("id")
);

COMMIT;

-- Rollback:
--   DROP TABLE IF EXISTS "rendicion_rechazos";
--   DROP TABLE IF EXISTS "rendicion_transferencias";
--   DROP TABLE IF EXISTS "rendicion_cheques";
--   DROP TABLE IF EXISTS "rendiciones_hoja_ruta";
