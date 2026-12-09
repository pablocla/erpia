# Propuesta: unicidad de `numero` por empresa (Agro Fase 0)

**Estado: NO aplicada.** No está en `prisma/migrations/`, así que ni `prisma migrate deploy`
ni el build la toman. No se corrió `prisma migrate` ni `db push`.

| Archivo | Qué hace | Riesgo |
|---|---|---|
| `01-check-duplicados.sql` | Sólo lectura: nombres de índices, duplicados por (empresa, numero), huérfanos | Ninguno |
| `02-agro-unique-por-empresa.sql` | `agro_contratos` / `agro_liquidaciones`: unique global → `(empresaId, numero)` | Bajo (relaja una restricción) |
| `03-recibo-op-empresa.sql` | Opción B: agrega `empresaId` a `recibos` / `ordenes_pago`, backfill, unique por empresa | Medio: exige PR de código previo |

## Cómo aplicar (manual, fuera de horario de caja)

1. Backup / branch de Supabase.
2. Correr `01-check-duplicados.sql`. La sección 1 y 2 deben devolver **0 filas**. Confirmar en
   la sección 0 que los índices se llaman `<tabla>_numero_key`; si no, ajustar los `DROP INDEX`.
3. Agro: correr `02-agro-unique-por-empresa.sql` y, en el mismo PR, cambiar `schema.prisma`
   (`numero String` + `@@unique([empresaId, numero])` en `AgroContrato` y `AgroLiquidacion`).
   Opcional después: sacar el `E{empresaId}` del formato en `formatearNumeroAgro`
   (lib/agro/agro-service.ts) — el parser ya acepta ambos formatos.
4. Recibo / OrdenPago: ver abajo. No aplicar `03` sin el PR de código.
5. Para registrar en el historial de Prisma: copiar el SQL a
   `prisma/migrations/<timestamp>_numero_unique_por_empresa/migration.sql` y
   `npx prisma migrate resolve --applied <carpeta>` (no interactivo).

## Recibo / OrdenPago — no tienen `empresaId`

La empresa se deriva de `clienteId` / `proveedorId`. Alternativas:

- **A (recomendada a corto plazo, sin schema):** mantener el `@unique` global y que la
  numeración sea única por construcción: secuencia atómica por empresa
  (`lib/numeracion/secuencia-empresa.ts`) + prefijo de empresa (`REC-E{empresaId}-000001`),
  igual que se hizo con contratos/liquidaciones agro. Resuelve concurrencia y colisión entre
  empresas sin migración. Toca cobros / pagos / fiado / cuentas → fuera del alcance de Fase 0.
- **B (definitiva):** `03-recibo-op-empresa.sql` — columna `empresaId` desnormalizada,
  backfill, `@@unique([empresaId, numero])`. Requiere setear `empresaId` en los 5 `create`
  (cobros-service, pagos-service, fiado-service, cuentas-service ×2) antes del paso B.
- Descartada: `@@unique([clienteId, numero])` — permitiría repetir números dentro de la misma
  empresa para clientes distintos.
