# G-03 (CLV-06 fase 2) — Tope de descuento, PIN de supervisor, auditoría y gate de CI

Rama: `feat/g03-descuento-supervisor` (desde origin/main `ca0c8bb`). Sin cambios de schema ni migraciones.

## Qué había antes
- Fase 1 (CLV-06) protegía `anular-venta`, `devolucion`, `cierre-z` y `caja/movimientos` con `requirePermiso`.
- `descuentoMaxPct` existía solo como dato en `lib/auth/roles.ts` (cajero 10, gerente 20, `vendedor_ruta` 15); el servidor no lo aplicaba.
- No había PIN de supervisor ni logs de anulación/devolución/cierre Z/movimientos de caja.
- `scripts/audit-api-guards.mjs` era advisory y no miraba `pos/` ni `caja/`.

## Qué se agregó
| Pieza | Archivo |
|---|---|
| Tope efectivo, PIN de supervisor (bcrypt), bloqueo de intentos, auditoría | `lib/pos/descuento-supervisor.ts` |
| Control en la venta POS | `app/api/pos/venta/route.ts` (`autorizacionSupervisor: { pin, motivo }`) |
| Control en la sincronización offline | `app/api/pos/sync/route.ts` |
| Definir/consultar el PIN propio (dueño/gerente) | `app/api/pos/supervisor-pin/route.ts` |
| Tope por empresa y rol | `app/api/pos/descuento-config/route.ts` |
| Logs de anulación, devolución, cierre Z, movimiento de caja | rutas correspondientes |
| Diálogo para pedir el PIN en el POS | `components/pos/supervisor-pin-dialog.tsx`, `app/dashboard/pos/page.tsx` |
| Gate de CI por handler | `scripts/lib/api-guard-audit.mjs`, `scripts/audit-api-guards.mjs`, `__tests__/auth/api-guards-pos-caja.test.ts` |

## Persistencia sin schema
- **Tope por empresa y rol:** `ParametroFiscal`, clave `descuento_max_pct:{rol}`. Si no hay fila, rige el default de `roles.ts`.
- **PIN de supervisor:** `ParametroFiscal`, clave `pin_supervisor:{usuarioId}`, categoría `pin_supervisor`, hash bcrypt en `descripcion`. El PIN en claro no se guarda, no se loguea y no se devuelve nunca.
- **Auditoría:** `LogActividad`. Como la tabla no tiene `empresaId`, el detalle es JSON con `empresaId`, usuario, rol, monto, descuento%, motivo y, en los overrides, `solicitante` y `autorizo`.

## Reglas
1. Descuento efectivo = descuento de línea + descuento global (misma suma que el cálculo de totales). Si supera el tope del rol/empresa y no hay PIN → **403** `DESCUENTO_REQUIERE_SUPERVISOR`.
2. El PIN solo vale si es de un **dueño o gerente activo de la misma empresa**, distinto de quien pide, y si el tope propio del supervisor cubre el descuento. Si no → 403.
3. El motivo es obligatorio cuando hay override (400 si falta).
4. 5 PINs fallidos en 15 minutos por usuario solicitante → **429** (se cuentan en `logs_actividad`, acción `pin_supervisor_fallido`).
5. Roles legacy no catalogados (p. ej. `vendedor`) se evalúan como cajero (10%). Roles sin `dar_descuentos` (p. ej. mozo) → tope 0.
6. Todas las rutas nuevas usan `getAuthContext` + `whereEmpresa`; configurar topes requiere `requirePermiso(configuracion, editar)`.

## Gate de CI
- `__tests__/auth/api-guards-pos-caja.test.ts` corre en `npm test`: falla si algún handler de `app/api/pos/**` o `app/api/caja/**` no usa `getAuthContext`/`withAuthAndTenant`, o si un handler sensible (anular-venta, devolucion, cierre-z POST, caja/movimientos POST, descuento-config PUT) no usa `requirePermiso`.
- `npm run audit:guards` corre el mismo chequeo y sale con código 1 si hay violaciones. Se agregó a `verify` (`npm run test && npm run audit:guards && npm run build`). **No se agregó al `build` de Vercel.** El workflow `.github/workflows/verify.yml` ya ejecutaba `node scripts/audit-api-guards.mjs`, así que también queda estricto para pos/caja.

## Residuales
- Ventas offline: si un pedido de `/api/pos/sync` supera el tope, no se sincroniza y queda en la cola local. No hay flujo para pedir el PIN en la cola offline.
- `/api/pos/auth/pin` (cambio de cajero) sigue guardando/comparando `Usuario.pinCode` en texto plano y sin rate limit. No se tocó porque es otro flujo.
- No hay pantalla de configuración de PIN/topes en el dashboard: solo las APIs.
- El log de override se escribe después de crear la venta; si falla, la venta igual responde OK (el log nunca rompe la operación).
