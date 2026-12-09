# Numeración atómica por empresa

Rama `fix/numeracion-atomica` (base `feat/agro-fase0`, depende de ese merge: `lib/numeracion/secuencia-empresa.ts`).
Sin cambios de schema ni migraciones.

## Problema

Varios servicios numeraban con `findFirst(orderBy numero desc) + 1` (o `max(id)+1`) fuera de lock:

| Lugar | Antes | Riesgo |
|---|---|---|
| `cobros-service` (asiento), `pagos-service` (asiento), `activo-fijo-service` | máximo **global** (sin `empresaId`) | mezclaba el correlativo entre empresas (la empresa B continuaba desde el número de A) y duplicaba en concurrencia |
| `plantilla-asiento`, `conciliacion`, `transferencias`, `cheque`, `estados-financieros`, `inflacion`, `cierre-mensual/[action]` | máximo por empresa, sin lock | dos requests concurrentes tomaban el mismo número |
| `cobros-service` Recibo / `pagos-service` OP | `max(id global)+1` **fuera** de la transacción | colisión (P2002 contra `@unique` global) entre empresas y en concurrencia; número consumido aunque la tx falle |
| `parametro-service.proximoNumero` | `findUnique` + `update(ultimoNumero = leído + 1)` | dos requests devolvían el mismo número |
| `cuentas-service.aplicarRecibo/aplicarOrdenPago` | `max(numero)` global, 8 dígitos | idem (sin llamadores hoy) |

## Solución

- `siguienteNumeroEmpresa` (`lib/numeracion/secuencia-empresa.ts`): fila `ParametroFiscal` (`pais=AR`, `categoria=secuencia`) por empresa+clave. `updateMany increment` toma el lock de fila hasta el commit; la creación inicial es `createMany skipDuplicates` con piso = máximo existente. Se ejecuta con el cliente de la **transacción del llamador**: si la tx hace rollback, el incremento se revierte y **no se consume número (sin huecos)**. Se agregó la opción `pisoSoloAlCrear` (el piso solo se usa al crear la secuencia).
- **Asientos** (`lib/numeracion/asiento-numero.ts`): clave `seq:asiento`, la misma que usa `nextNumeroAsiento` de `asiento-service`. Todos los generadores comparten un correlativo por empresa. El piso (máx. `AsientoContable.numero` de la empresa) se reconsulta en cada llamada, así que convive con cualquier escritor legacy que siga fuera de la secuencia: la secuencia salta, no repite.
- **Recibo / Orden de Pago** (`lib/numeracion/documento-numero.ts`): secuencia por empresa (`seq:recibo`, `seq:orden_pago`) tomada **dentro** de la tx, con formato globalmente único por construcción:
  - `REC-E{empresaId}-NNNNNN` y `OP-E{empresaId}-NNNNNN` (6 dígitos, crece si pasa de 999999).
  - Piso al crear la secuencia: máximo numérico de los recibos/OP existentes de la empresa (formatos `REC-000123`, `00000130`, `REC-E1-000005`; se ignora `REC-FIADO-…`). Así no baja de lo ya emitido.
- **Numerador** (`proximoNumero`): `update ... increment` sobre la fila (lock de fila, valor devuelto ya incrementado). El alta inicial se serializa con una fila lock en `ParametroFiscal` (`lock:numerador:{tipo}:{sucursal}`, `categoria=lock`), porque con `sucursal NULL` la unique de `Numerador` no protege (NULLs distintos en Postgres). Formato de salida idéntico (`PREF-SUC-000001` / `PREF-000001`).
- `cuentas-service.aplicarRecibo/aplicarOrdenPago`: toman `empresaId` del cliente/proveedor (error `Cliente no encontrado` / `Proveedor no encontrado` si no existe) y numeran igual que cobros/pagos.

## Cambio visible de formato

Solo en Recibos y Órdenes de Pago **nuevos**: `REC-000123` → `REC-E1-000124`, `OP-000045` → `OP-E1-000046`, y los de `cuentas-service` (`00000006` → `REC-E1-000001`+). Los documentos ya emitidos no se tocan. Se revisó: ningún PDF, AFIP ni test parsea el formato (solo se muestra como `reciboNumero` / `numero` en UI y se usan strings mockeados). Las series `REC-FIADO-…` de fiado no cambian.

## Tests

`__tests__/numeracion/numeracion-atomica.test.ts` (Prisma en memoria con transacciones, undo y locks, `__tests__/agro/helpers/fake-agro-db.ts` extendido con recibo, ordenPago, numerador, cuentaCobrar/Pagar, tipoAsiento, plantillaAsiento, `update`, `findUnique`):
concurrencia sin duplicados (asientos, cobros, pagos, plantillas mezcladas con cobros, numerador), dos empresas independientes, continuidad desde numeración existente, rollback sin consumir número ni recibo/asiento, unicidad global de recibos/OP entre empresas. `__tests__/cc-cp/cuentas-service.test.ts`: fixture `cliente.findUnique` agregado.

## Residuales

- `fiado-service` sigue con `REC-FIADO-{max id de la empresa + 1}` (no estaba en el alcance): race dentro de la misma empresa.
- `Numerador` con `sucursal NULL` no tiene unique en DB; la serialización es por lock row (convención, no constraint).
- `Recibo.numero` / `OrdenPago.numero` siguen `@unique` global; el prefijo `E{empresaId}` evita colisiones. La migración a `@@unique([empresaId, numero])` sigue pendiente (`prisma/proposals/agro-fase0-unique-numero`).
- El piso inicial de recibos/OP legacy puede ser grande (el viejo número era un id global): el correlativo por empresa arranca después del mayor existente.
- El piso de asientos agrega una query `findFirst` por emisión (barata, indexada por empresaId+numero).
- Cualquier escritor de asientos fuera de los listados que use `findFirst+1` convive (la secuencia lo salta) pero puede duplicar entre sí; no se encontraron más con `git grep`.