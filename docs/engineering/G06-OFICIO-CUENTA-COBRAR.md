# G-06 — CuentaCobrar del saldo de un Oficio

Rama `fix/g06-oficio-cuenta-cobrar` (sobre `fix/g06-saldo-cc-ref`). Sin schema ni migraciones.

## Vínculo

`OficioTrabajo.cuentaCorrienteId` (campo que ya existía y nadie usaba; guarda el id de la `CuentaCobrar`) + `observaciones = "OFICIO:{trabajoId}|Saldo trabajo #N"`. `CuentaCobrar` no tiene `empresaId`: todo acceso va con `cliente: { empresaId }`. Lógica en `lib/oficios/oficio-cuenta-cobrar.ts`.

## Alta (aprobación)

La CC se crea (monto = `acordado − round(acordado × %seña)`, igual que `pagar-saldo`; vence en `fechaPactada` si es futura, si no a 30 días) en estas vías, siempre dentro de una transacción:

| Vía | Archivo |
|---|---|
| Aprobación pública del presupuesto | `aprobarPresupuestoPublico` (update + CC en un solo commit) |
| Seña MP (PRESUPUESTADO → CONFIRMADO sin aprobación previa) | `aplicarSenaOficioDesdeMp` |
| Dueño pasa a CONFIRMADO/EN_CURSO o cambia monto/seña | `updateTrabajo` (CC en su propia transacción tras el update; si falla, se autocorrige en el próximo cambio/aprobación) |

Reglas: solo con `clienteId` del mismo tenant y saldo > 0; sin cliente no se crea nada y el resto funciona igual. **Idempotente:** la CC se crea y se "reclama" con `updateMany({ cuentaCorrienteId: null })`; si otra aprobación ganó, se borra la CC recién creada. Re-aprobar re-sincroniza el monto solo si la CC está intacta (`pendiente`, `montoPagado 0`).

## Cobro del saldo

Gate único `updateMany({ saldoPagado: false → true })` (webhook MP `aplicarSaldoOficioDesdeMp` y cobro manual `registrarCobroSaldoTrabajo`). Solo el ganador, en la misma transacción, liquida la CC (`montoPagado = montoOriginal`, `saldo = 0`, `estado = "pagada"`) y asienta caja. Webhook repetido, webhook + manual, o dos webhooks en paralelo no duplican nada. La liquidación no toca CC de otra empresa ni una CC ya pagada.

## Cambios de comportamiento

- Cobro manual repetido sobre un trabajo ya cobrado ahora es **no-op** (antes reescribía `medioPagoFinal`/estado y no asentaba caja por una lectura vieja).
- Se actualizaron los tests de mocks viejos: `batch2-demos-tasar-oficios`, `batch3-plg-oficios`, `g06-saldo-ref` (el gate ahora es `updateMany`, el manual usa `$transaction`).

## Residuales

- Trabajos aprobados **antes** de este cambio no tienen CC y no se les crea al cobrar (no se inventa retroactivo). Backfill posible por script si se quiere.
- Pagos parciales del saldo no existen en el flujo actual: al confirmar se liquida completo.
- La seña no genera CC (solo el saldo).
- El campo se llama `cuentaCorrienteId` pero apunta a `cuentas_cobrar.id` (sin FK).
