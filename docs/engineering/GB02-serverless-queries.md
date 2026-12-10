# GB-02 — Exports de route y queries calientes

Rama: `perf/gb02-serverless-queries-and-route-exports` desde `origin/main` (`80e912be`). Sin schema, sin migraciones, sin `vercel.json`.

## Qué se movió

`app/api/pos/venta/route.ts` exportaba `calcularLinea` y `tipoCbteDesde` además de `GET` y `POST`. Next genera `.next/types` y eso rompe con TS2344: una route solo puede exportar handlers HTTP.

Las dos funciones pasaron tal cual (misma fórmula de neto/IVA/total y el mismo mapa AFIP) a `lib/pos/venta-helpers.ts`. La route las importa. El test `__tests__/api/pos-venta-route.test.ts` también. Los casos nuevos están en `__tests__/pos/venta-helpers.test.ts`.

El techo de listados está en `lib/api/resolve-take.ts` (`resolveTake`, máximo 200).

## Queries que ganaron tope

| Endpoint | Antes | Ahora |
|---|---|---|
| `GET /api/productos` | Tres `findMany` sin `take` (listado, código de barras exacto y `contains`) | `take: resolveTake(take ?? limit)`. Sin parámetro, 200. Si piden menos, se respeta. |
| `GET /api/clientes` | `take` con default 100 y techo **500** (la UI manda 500 y hasta 5000) | Mismo `take` y el mismo default 100, techo **200** |
| `GET /api/facturas` | Ya paginaba con techo 200 (`page` / `pageSize` / `take`) | Sin cambio de `take` |

`bajoStock=true` en productos sigue filtrando `stock <= stockMinimo` en memoria, pero sobre el page ya topado. Prisma no compara dos columnas en `where`.

## N+1

En los archivos auditados no había un `for` con `await prisma` por id.

`GET /api/dashboard/buen-dia` hacía ocho agregados (`count` / `aggregate` / `findFirst`) uno detrás del otro. No traen filas de una tabla. Quedaron en un solo `Promise.all`, cada uno con su `.catch`, así que un modelo ausente sigue devolviendo cero. No hay `findMany` que topar.

## Cache y secretos

Estos GET (y el POST de venta B2B) responden `Cache-Control: private, no-store`:

- `/api/dashboard/buen-dia`
- `/api/productos`
- `/api/clientes`
- `/api/facturas`
- `/api/ventas` (201)

No se sacó ningún campo de los JSON: en estos payloads no viajan `password`, `pinCode`, `automationApiKeyHash` ni tokens. `Cliente` y `Producto` no tienen esos campos. `GET /api/clientes` incluye `vendedor: true`, que trae los escalares de `Vendedor` y no anida `Usuario`. `GET /api/facturas` ya selecciona `vendedor` como `{ id, nombre }`. `POST /api/ventas` devuelve una proyección (`id`, totales, líneas), no el modelo entero. Los guards siguen siendo `getAuthContext` / `withAuthAndTenant` y `whereEmpresa`.

## Residuales

- La UI no pagina productos: POS, ventas, listas de precio, picking e industria piden `/api/productos` y ahora reciben como máximo 200, ordenados por nombre. No hay `skip` en ese endpoint.
- Clientes: `app/dashboard/clientes/page.tsx` pide `take=5000`; POS, presupuestos y cuentas a cobrar piden `take=500`. El DataTable pagina en el cliente, así que por encima de 200 clientes el resto no entra. Algunos fetch mandan `limit` (`ot-dialog`, veterinaria); el API solo lee `take` y `skip` (igual que antes).
- `POST /api/ventas` no lista. El descuento de stock en `lib/ventas/crear-venta-stock-service.ts` sigue en un `for` con `findFirst` + `update` dentro de la transacción. No se reescribió: el control de stock insuficiente y el rollback dependen de ese orden.
- `GET /api/pos/venta` recorre `RETAIL_EXTENSION_SKUS` con `await canUseSku`. No es Prisma y no estaba en el alcance de los listados.
- Otros listados (banco, cuentas a cobrar/pagar, maestros, envases) siguen con techo 500. Fuera de este corte.
- `facturas` ya estaba en 200. No se le inventó otro límite.
