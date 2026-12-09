# G-10 — Resiliencia de integraciones (POS offline, CAEA, Mercado Libre, Tienda Nube)

Rama `test/g10-resiliencia-integraciones` desde origin/main. Sin schema ni migraciones. Tests: `__tests__/g10/*` (red mockeada, sin tocar AFIP/ML/TN reales).

## Cobertura
| Área | Tests |
| --- | --- |
| POS offline (`/api/pos/sync` + `lib/pos/offline-queue`) | idempotencia por `idLocal` (reintento, batch repetido, formato viejo), numeración correlativa, rollback + reintento, cross-tenant de `clienteId`, cola IndexedDB (dedupe, migración legacy) |
| CAEA (`caea-service`, `caea-informar`, `emitir-caea-factura`) | solicitar OK/sin CAEA/timeout, informar uno a uno (R, timeout), reintento solo del pendiente, cada número una vez, emisión sin renumerar, atajos idempotentes, CAEA vencido |
| ML | refresh proactivo, 401 → refresh + 1 reintento, sin loop, refresh single-flight, timeout/5xx/429 acotados, pedidos duplicados/simultáneos, stock absoluto repetible |
| TN | 429 Retry-After, timeouts acotados, 401 sin reintento, pedidos duplicados/simultáneos, stock absoluto repetible |
| Webhooks ML/TN | 502 en fallas transitorias (el origen reintenta), 200 en permanentes |

## Bugs corregidos (cambio mínimo)
1. `app/api/pos/sync/route.ts`: sin idempotencia — si la respuesta se perdía y el cliente reintentaba, se duplicaban ticket, stock y caja. Ahora marca `[offline:<idLocal>]` en `observaciones` y deduplica dentro de la transacción (también reconoce el formato viejo). Además valida que `clienteId` sea de la empresa.
2. `lib/mercadolibre/mercadolibre-api.ts`: solo refrescaba por `tokenExpiresAt`; un 401 real fallaba. Ahora 401 → renueva y reintenta una vez; el refresh es single-flight (el refresh_token de ML es de un solo uso).
3. `mlFetch`/`tnFetch`: sin timeout ni reintentos. Nuevo `lib/integrations/http-resilience.ts` (timeout 15 s, 2 reintentos con backoff en red/429/502-504 solo en métodos idempotentes; POST solo con 429).
4. Dedupe de pedidos ML/TN por `contains "ML-ORDER:123"` también matcheaba `1234` → ahora con delimitador `" |"`. `recibirPedidoML/TN` colapsan webhooks simultáneos (single-flight, por instancia).
5. Webhooks ML/TN devolvían 200 ante cualquier error → el pedido se perdía. Ahora 502 si es transitorio (el origen reintenta; la importación es idempotente), 200 si es permanente.
6. `lib/afip/caea-informar.ts` (mínimo): marca `caea_informada` cada factura apenas AFIP la acepta (antes, en bloque al final).
7. `lib/afip/emitir-caea-factura.ts` (mínimo): no re-emite con CAEA una factura que ya tiene CAE (`emitida` + `cae`).

## Hallazgos NO corregidos (lib/afip, no triviales — decidir con Pablo)
- **CAEA anterior huérfano**: `informarComprobantesCaeaPendientes` filtra por `Empresa.caeaVigente`; al pedir el CAEA de la quincena siguiente, las facturas del CAEA anterior no se informan nunca (riesgo de plazo fiscal). Test `it.fails` lo documenta. Fix sugerido: agrupar pendientes por `caea` distinto de null.
- **Doble autorización por timeout**: en `solicitar-cae-factura.ts:411` un timeout de red cae al fallback CAEA, pero AFIP pudo haber autorizado el CAE. Falta consultar `FECompUltimoAutorizado`/`FECompConsultar` antes de emitir con CAEA.
- **Concurrencia en informar**: cron + `PUT /api/afip/caea` simultáneos pueden informar dos veces el mismo comprobante (no hay lock).
- `POST /api/afip/caea` no evita pedir un CAEA ya otorgado para la quincena (pisa `caeaVigente`).
- `isAfipNetworkError` no cubre `ECONNRESET`, `EAI_AGAIN`, `ESOCKETTIMEDOUT`, `fetch failed`.
- Una caída tras aceptación de AFIP pero antes del `updateMany` deja el comprobante re-informable; AFIP lo rechazará y quedará en error permanente (hace falta tratar "ya informado" como éxito).

## Residuales ML/TN/POS
- Dedupe de pedidos: single-flight es por instancia; entre instancias serverless sigue siendo check-then-create (no hay unique, requeriría schema).
- `publicarProductoMasivo*` no es idempotente (republicar crea publicaciones duplicadas); ML fuerza `available_quantity >= 1` con stock 0 (sobreventa).
- TN sincroniza solo la primera variante. Pedidos cancelados después de importados no se revierten.
- `/api/pos/sync` descuenta stock con read-modify-write (no `decrement`) y toma el número de ticket con `findFirst` (la carrera la cubre la rama de numeración atómica, no main).
- `lib/pos/pos-offline-queue.ts` no se usa (código muerto) y su sync no manda `idLocal` a `/api/pos/venta`.