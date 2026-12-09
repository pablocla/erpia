# Agro Fase 0 — granos: rutas, stock, numeración y unicidad

Rama `feat/agro-fase0` (base `origin/main` ca0c8bb). Sin push, sin migraciones aplicadas,
sin tocar `vercel.json` ni `lib/precios.ts`. Líneas "antes" referidas a ca0c8bb.

## Veredicto de los hallazgos de auditoría

| # | Hallazgo | Veredicto | Evidencia (ca0c8bb) |
|---|---|---|---|
| 1 | `/dashboard/agro/*` llama a `/api/agro/{granos,silos,balanza,contratos,liquidaciones,lotes,dashboard,pizarra}` y sólo existe cannabis | **Cierto** | `app/api/agro/` sólo tiene `cannabis/*`. Llamadas: `balanza/nuevo/page.tsx:29-31,73`, `balanza/page.tsx:55`, `contratos/nuevo/page.tsx:27,57`, `contratos/page.tsx:61`, `liquidaciones/nuevo/page.tsx:27,74`, `liquidaciones/page.tsx:51`, `lotes/page.tsx:37,66`, `pizarra/page.tsx:43-44,75`, `agro/page.tsx:76-79`. También faltaban `/api/agro/productor/resumen` (`productor/page.tsx:41`), `clima`, `ndvi`, `maquinas`, `mapa`, `riego`, `sensores` (`iot/*`, `components/agro/iot/*`) |
| 1b | Grano agro en catálogo comercial sin marca de piloto | **Cierto** | `components/marketing/claverp-product-hub.tsx:142` ("Balanza & Acopio Granos", promete cartas de porte). `clavergrow-product-hub.tsx:82-83` ("Balanza y CPE", "Sensores y riego"). El nav ya lo marcaba `demo` (`lib/comercial/go-live-nav-badges.ts:42`) |
| 2 | `carta-porte/page.tsx` `handleEmitir` simula con `setTimeout` | **Cierto** | `app/dashboard/agro/carta-porte/page.tsx:44-61` (`setTimeout` 500 ms → toast "CPE emitida/confirmada") y bloque "CPE confirmada. El camión ya puede circular con documentación validada." al final |
| 3 | Salida sin validar stock; sin tope de contrato ni capacidad | **Cierto** (ya había `$transaction`, faltaban las validaciones) | `lib/agro/agro-service.ts:244-252` descuenta sin chequear (stock negativo posible) ni capacidad; `:254-260` sólo suma en entradas y sin tope; `:248,256` `update where {id}` sin empresa (IDs de otra empresa aceptados). `crearLiquidacion` `:338-369` sin transacción ni validación |
| 4 | Numeración `findFirst+1` en agro-service y asiento-service | **Cierto** | `agro-service.ts:212-217` (ticket), `:290-296` (contrato, fuera de tx), `:344-349` (liquidación, fuera de tx); `lib/contabilidad/asiento-service.ts:28-34` (`nextNumeroAsiento`: en tx pero READ COMMITTED sin lock → números repetidos silenciosos, `asientos_contables` no tiene unique) |
| 5 | `numero @unique` global en AgroContrato / AgroLiquidacion / Recibo / OrdenPago | **Cierto** | `prisma/schema.prisma:6595` (AgroContrato), `:6624` (AgroLiquidacion), `:3193` (Recibo), `:3283` (OrdenPago). Recibo (`:3191-3223`) y OrdenPago (`:3280-3307`) **no tienen empresaId**. AgroTicketBalanza ya era `@@unique([empresaId, numero])` (`:6588`) |

### Severidad del punto 5

- **Agro → P0 (confirmado):** la numeración era por empresa (`CTR-2026-0001`, `agro-service.ts:291-296`, `:344-349`) contra un unique global → el primer contrato/liquidación de la segunda empresa daba P2002. **Mitigado en código** (formato `CTR-AAAA-E{empresaId}-NNNN`), migración propuesta.
- **Recibo / OrdenPago → P1 (no P0 activo):**
  - `lib/cobros/cobros-service.ts:175-176` y `lib/pagos/pagos-service.ts:179-180`: `REC-/OP-{max(id global)+1}` calculado **fuera** de la transacción → no colisiona entre empresas por diseño, pero dos cobros/pagos simultáneos de **cualquier** empresa generan el mismo número → P2002 → el cobro falla (una empresa puede hacer fallar a otra) y el correlativo expone el volumen global.
  - `lib/fiado/fiado-service.ts:322-326`: `REC-FIADO-{último id de la empresa + 1}` → único por construcción salvo carrera.
  - `lib/cc-cp/cuentas-service.ts:85-91` (recibo `00000001` por empresa) contra unique global → **colisionaría entre empresas (P0 latente)**, pero `aplicarRecibo`/`aplicarOrdenPago` no tienen llamadores en `app/` ni `lib/`. `:239-240` OP global.

## Qué se hizo

### Rutas nuevas (`app/api/agro/*`)
`granos`, `silos`, `balanza`, `contratos`, `liquidaciones`, `lotes`, `pizarra` (GET + POST),
`dashboard` (GET), `productor/resumen` (GET). Todas: `getAuthContext` → `empresaId` del token;
el servicio filtra con `whereEmpresa`. Bodies con zod `.strict()` (`lib/agro/agro-schemas.ts`;
un `empresaId` en el body → 400). Queries con zod (strip). Errores: `AgroError` 400/404/409,
P2002 → 409, resto 500 sin detalle (`lib/agro/agro-route-utils.ts`).
Cualquier ID referenciado de otra empresa (grano, silo, contrato, proveedor, cliente) → **404**.

### Clima / NDVI / máquinas / sensores / riego
Sin backend (NDVI/drones fuera de alcance): `app/dashboard/agro/page.tsx` ya no llama
`/api/agro/clima` ni `/api/agro/ndvi` y muestra tarjetas "Próximamente";
`iot/`, `iot/maquinaria`, `iot/riego`, `iot/sensores` muestran `ProximamenteCard`
(`components/agro/proximamente-card.tsx`). Los componentes `components/agro/iot/*` quedan sin uso (no se borraron).

### Catálogo
`claverp-product-hub.tsx`: "Balanza & Acopio Granos (piloto)" + "Carta de porte (wscpe) próximamente".
`clavergrow-product-hub.tsx`: "Balanza (piloto) · CPE próximamente", "Sensores y riego · próximamente".
Precio sin cambios; `lib/precios.ts` no se tocó (el precio del hub está hardcodeado en el componente, no viene de precios.ts).

### Carta de porte
Se eliminó la simulación. Botón deshabilitado "Emitir CPE · wscpe próximamente", badge
"Sin emitir", texto que indica generar la CPE en AFIP y cargar su número en el ticket de balanza.
Nunca se muestra una CPE como emitida/confirmada.

### Stock y contratos (`agroService.crearTicket`, una sola `$transaction`)
1. Grano / proveedor / silo / contrato de la empresa (404).
2. Salida: exige silo; `updateMany where stockActualTn >= neto` → si 0 filas, 409 "Stock insuficiente".
   Entrada: `updateMany where stockActualTn <= capacidad - neto` → 409 por capacidad. Silo con otro grano → 409.
3. Contrato: compra↔entrada, venta↔salida; grano igual; estado abierto/parcial;
   `updateMany where toneladasEntregadas <= pactadas - neto` → 409 sobre-entrega; estado → `parcial` / `cerrado`.
4. Número atómico y alta del ticket. Cualquier error revierte todo (stock, contrato, secuencia).
Los updates condicionales se re-evalúan con el lock de fila → correctos con requests concurrentes.
`crearLiquidacion`: tx, lock del contrato, sólo contratos de compra, mismo proveedor, Σ liquidado ≤ pactado.
UI: balanza/nuevo lista contratos `abierto,parcial` del tipo correcto; liquidaciones/nuevo incluye `cerrado`.

### Numeración atómica (`lib/numeracion/secuencia-empresa.ts`)
Sin schema nuevo: `ParametroFiscal` (`clave = seq:...`, `pais = "AR"`, `categoria = "secuencia"`).
`updateMany valor = valor + 1` (lock de fila hasta el commit) → `findFirst` del valor; alta inicial con
`createMany skipDuplicates` (ON CONFLICT DO NOTHING, no aborta la tx) y piso = máximo existente.
- Agro: `seq:agro_ticket`, `seq:agro_contrato:{año}`, `seq:agro_liquidacion:{año}`; continúa desde la numeración legacy.
- Asientos: `nextNumeroAsiento` (asiento-service) usa `seq:asiento`. El piso (máximo existente) evita
  repetir números emitidos por los servicios que todavía usan `findFirst+1` (ver residuales).
- Exige `empresaId` entero > 0 (antes un `empresaId` undefined generaba `where {}` = máximo global).

### Migración (NO aplicada)
`prisma/proposals/agro-fase0-unique-numero/` (fuera de `prisma/migrations`): `01-check-duplicados.sql`
(sólo lectura), `02-agro-unique-por-empresa.sql`, `03-recibo-op-empresa.sql` (opción B) y `README.md`
con el procedimiento y la alternativa sin schema para Recibo/OrdenPago.

## Tests
- `__tests__/agro/agro-fase0-service.test.ts` (18): cross-tenant 404, stock insuficiente, salida sin silo,
  capacidad, silo con otro grano, sobre-entrega y estados, tipo de contrato, **rollback** (stock revertido,
  sin ticket ni secuencia), salidas/entregas concurrentes, liquidación sobre pactado, numeración concurrente
  (25 tickets, 20 contratos en 2 empresas), continuidad desde legacy, secuencia de asientos con piso;
  control que demuestra que el patrón viejo `findFirst+1` repite bajo concurrencia.
- `__tests__/agro/agro-fase0-routes.test.ts` (8): 401, `.strict()` 400, tara ≥ bruto 400, 404 cross-tenant
  en balanza/contratos/liquidaciones/silos/lotes/pizarra/productor, listados propios, happy path, 409 capacidad.
- `__tests__/agro/helpers/fake-agro-db.ts`: Prisma en memoria con transacciones, undo, locks de fila
  (re-chequeo del WHERE post-lock) y unicidad. **No es Postgres**: valida la lógica bajo la semántica de locks;
  una prueba contra Postgres real queda como residual.
- Ajustes: `agro-service.test.ts` (mock del grano por la nueva validación) y `asiento-service.test.ts`
  (los fixtures no traían empresaId; se pasa explícito).

## Decisiones
- Formato `CTR/LIQ-AAAA-E{empresaId}-NNNN` hasta aplicar 02 (evita el P0 sin migración).
- Salida exige silo; entrada sin silo se permite (no mueve stock).
- Tope de liquidación = toneladas pactadas (no entregadas) para no bloquear flujos de anticipo.
- Queries GET con zod en modo strip (no `.strict()`) para no romper por parámetros extra del cliente.
- Asientos: se cambió sólo el generador central de asiento-service; el piso protege la convivencia con los otros servicios.

## Residuales
- Otros generadores de asientos con `findFirst+1`: `lib/cobros/cobros-service.ts:241`, `lib/pagos/pagos-service.ts:279`,
  `lib/contabilidad/activo-fijo-service.ts:148` (**sin filtro de empresa**: numeración global),
  `lib/contabilidad/plantilla-asiento-service.ts:92`, `lib/banco/conciliacion-service.ts:294`,
  `lib/banco/transferencias-service.ts:17`, `lib/cheques/cheque-service.ts:46`,
  `lib/contabilidad/estados-financieros-service.ts:239`, `lib/contabilidad/inflacion-service.ts:122`,
  `app/api/contabilidad/cierre-mensual/[action]/route.ts:17`. Migrarlos a `siguienteNumeroEmpresa(..., "seq:asiento")`.
- Recibo / OrdenPago: numeración fuera de tx (P1) — alternativa A del README.
- `lib/config/parametro-service.ts:137-171` (Numerador) lee y suma sin lock: mismo patrón.
- No hay anulación de tickets/contratos (reversa de stock) ni endpoints PATCH.
- Retenciones de liquidación simplificadas; Float en toneladas/importes (fuera de alcance).
- Fuera de alcance, sin tocar: wscpe, wslpg, SISA, bimonetario, Float→Decimal.
