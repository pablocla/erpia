-- GB-05 — PROPUESTA, NO APLICADA.
-- Empresa no tiene stripeCustomerId (grep vacío en schema y código).
-- El portal busca el customer en Stripe por metadata empresaId y, si no existe, lo crea.
-- Hasta correr este SQL, el id queda solo en Stripe y cada apertura puede repetir search/list.
-- No modifica prisma/schema.prisma en esta rama.

ALTER TABLE "empresas"
  ADD COLUMN IF NOT EXISTS "stripeCustomerId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "empresas_stripeCustomerId_key"
  ON "empresas" ("stripeCustomerId")
  WHERE "stripeCustomerId" IS NOT NULL;

-- Cuando se aplique, el portal debería leer/escribir empresas."stripeCustomerId"
-- y dejar de depender de customers.search / customers.list.
