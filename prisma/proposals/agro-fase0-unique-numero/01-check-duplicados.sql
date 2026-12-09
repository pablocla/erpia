-- Agro Fase 0 — chequeo previo (SOLO LECTURA). Correr en psql/Supabase SQL editor
-- contra la base de destino ANTES de aplicar 02 o 03. Todas las consultas de la
-- sección 1 deben devolver 0 filas; si devuelven filas, NO aplicar y resolver a mano.

-- 0) Nombres reales de los índices únicos actuales (el schema se aplicó con db push;
--    los nombres esperados son los default de Prisma: <tabla>_numero_key).
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE tablename IN ('agro_contratos', 'agro_liquidaciones', 'recibos', 'ordenes_pago')
  AND indexdef ILIKE '%UNIQUE%'
ORDER BY tablename, indexname;

-- 1) Conflictos por (empresa, numero) — deben ser 0 filas.
--    (Hoy el @unique es global, así que en teoría no puede haber; se verifica igual
--    por si algún índice se borró a mano.)
SELECT 'agro_contratos' AS tabla, "empresaId", numero, COUNT(*) AS n, array_agg(id ORDER BY id) AS ids
FROM agro_contratos GROUP BY "empresaId", numero HAVING COUNT(*) > 1;

SELECT 'agro_liquidaciones' AS tabla, "empresaId", numero, COUNT(*) AS n, array_agg(id ORDER BY id) AS ids
FROM agro_liquidaciones GROUP BY "empresaId", numero HAVING COUNT(*) > 1;

-- Recibo / OrdenPago NO tienen empresaId: la empresa sale de clientes / proveedores.
SELECT 'recibos' AS tabla, c."empresaId", r.numero, COUNT(*) AS n, array_agg(r.id ORDER BY r.id) AS ids
FROM recibos r JOIN clientes c ON c.id = r."clienteId"
GROUP BY c."empresaId", r.numero HAVING COUNT(*) > 1;

SELECT 'ordenes_pago' AS tabla, p."empresaId", o.numero, COUNT(*) AS n, array_agg(o.id ORDER BY o.id) AS ids
FROM ordenes_pago o JOIN proveedores p ON p.id = o."proveedorId"
GROUP BY p."empresaId", o.numero HAVING COUNT(*) > 1;

-- 2) Filas que impedirían el backfill de empresaId en recibos / ordenes_pago (03) — 0 filas.
SELECT 'recibos sin cliente' AS problema, r.id FROM recibos r
LEFT JOIN clientes c ON c.id = r."clienteId" WHERE c.id IS NULL;
SELECT 'ordenes_pago sin proveedor' AS problema, o.id FROM ordenes_pago o
LEFT JOIN proveedores p ON p.id = o."proveedorId" WHERE p.id IS NULL;

-- 3) Informativo: números "compartidos" entre empresas que hoy bloquea el unique global
--    (muestra el riesgo: formatos por empresa como 00000001 colisionarían).
SELECT r.numero, COUNT(DISTINCT c."empresaId") AS empresas
FROM recibos r JOIN clientes c ON c.id = r."clienteId"
GROUP BY r.numero HAVING COUNT(DISTINCT c."empresaId") > 1;
