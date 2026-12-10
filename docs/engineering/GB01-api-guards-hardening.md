# GB01 — Blindaje de guards en la API

`npm run audit:guards` separa tres contadores y sale 1 si queda alguna ruta privada P0/P1 sin guard:

- `Public allowlisted`
- `Unguarded private`
- `P0/P1 unguarded`

El gate por handler de `app/api/pos` y `app/api/caja` (`auditGuardedRoutes`) no cambió.

## Qué se blindó

Handlers que leían o escribían datos de una empresa y no pasaban por un guard que el scanner viera:

- AFIP: `emitir-factura`, `padron`, `wscdc`, `tipos-comprobante`, `setup-homologacion`. El setup ya no hace upsert por CUIT del body: solo actualiza la empresa del JWT. Un CUIT de otra empresa responde 404.
- `agenda`: profesional, cliente y servicio tienen que ser de la empresa del token (404 si no).
- `agentes-keys`: dejó de usar la empresa fija `1`. Alta con zod. Borrar una key de otra empresa es 404.
- `auth/cambiar-password` y `auth/me` usan `getAuthContext`.
- Contabilidad, impuestos, precios (`escalones`, `items`, `resolver`), series, historia clínica, membresías, TES, cotizaciones e impresoras: `getAuthContext` al inicio de cada handler. Precios y series filtran por la empresa del token.
- `config/asientos` ignora el `empresaId` de query (antes caía en `1`) y el PUT no actualiza un mapeo de otra empresa.
- `config/test`, `campus/agents/status` y `opo/test-protheus-discovery` exigen sesión.
- `ecommerce/checkout`, `portal/catalogo` y `portal/verify-cuit` usan la empresa del token. Si el body o la query piden otra, 404.
- `agent-city/presence` ya no agrega facturas, tickets ni pedidos de todas las empresas. El snapshot va con `empresaId` del JWT. `cuentaCobrar` no tiene `empresaId`: se filtra por `cliente.empresaId`.
- Crons: el scanner ahora reconoce `requireCronAuth`. `cron/ecommerce-sla` lo usa (antes comparaba el Bearer a mano y quedaba fuera del audit).
- Webhooks que no verificaban secreto: PedidosYa, Rappi (`validarSecretoCompartido`, fail-closed en producción), Vercel (`validarFirmaVercel`, HMAC-SHA1 o Bearer) y Telegram (el secreto deja de ser opcional en producción). CRM provision ya no acepta el fallback `dev-secret-token`.

Helpers que ya autenticaban y el scanner no veía, ahora cuentan como guard (no se les puso un JWT de tenant encima):

- `getClaverAnalystEmpresaContext` (ops, tenants, uat, impersonate, legacy-bridge)
- `getStakeholderContext` (portal claver-cliente)
- `requireAutomationAdmin`, `verifyAutomationRequest`, `verifyPollAuth`
- `getAgentContext` (API `v1/agents`, key de agente)
- `verifyWorkerSecret` (`ops/worker/execute`, fail-closed en producción)
- `requireCronAuth` / `verifyCronAuth`

## Allowlist (no llevan JWT)

Motivo en `PUBLIC_ROUTE_ALLOWLIST` y `PUBLIC_PREFIX_ALLOWLIST` (`scripts/lib/api-guard-audit.mjs`).

- `health` y el login: `auth/login`, `signup`, `register`, `google`, `demo`, `forgot-password`, `reset-password`, `refresh`, `protheus`.
- Onboarding y beacons que ya están en `RUTAS_PUBLICAS`: `ai/onboarding`, `ai/valor-rubro`, `analytics/track`, `onboarding/industry-demo`.
- Vitrina: `ecommerce/tienda`, `ecommerce/tienda/[slug]`, `menu-publico/[empresaId]` (solo GET), `agenda-publica/[empresaId]` (reserva anónima acotada al `empresaId` de la URL; profesional o servicio de otra empresa → 404).
- `hospitalidad/self-order`: responde 410 y no escribe.
- Prefijo `public/` (share token, leads, tasar, reporting con rol `public_viewer`) y `oficios/publico/` (token en la URL).
- Tokens de un solo uso: `p/[token]`, `p/[token]/aceptar`, `t/[token]`, `t/[token]/cancelar`.
- Callback OAuth (`verifyOAuthState`) y el chat de demo `agent-city/chat` (no lee tablas de un tenant).
- Webhooks con firma o secreto: Stripe, MercadoPago, MercadoLibre, Shopify, TiendaNube, WhatsApp, Telegram, CRM, Vercel, PedidosYa, Rappi, y `automation/webhooks/inbound` (`verifyAutomationRequest`).

## Residuales

- `opo/test-protheus-discovery` ahora exige JWT, pero el source sigue teniendo credenciales de laboratorio del discovery. Hay que rotarlas y sacarlas del repo. No es una ruta anónima; el audit no la marca unguarded.
- Checkout, catálogo B2B y `verify-cuit` dejaron de ser anónimos. La vitrina (`/api/ecommerce/tienda`) sigue pública; el pedido pasa por sesión del tenant.
- En producción, PedidosYa, Rappi, Telegram y el CRM rechazan si no está el secreto (`PEDIDOSYA_WEBHOOK_SECRET`, `RAPPI_WEBHOOK_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `CLAVER_WEBHOOK_SECRET`, con fallback `WEBHOOK_SECRET` donde aplica). En no-prod hace falta el secreto o `ALLOW_INSECURE_WEBHOOKS=1`.
- `verifyCronAuth` sigue permitiendo el request si falta `CRON_SECRET`. Los crons de este barrido usan `requireCronAuth`, que en producción es fail-closed.
- `agent-city/chat` sigue público a propósito (middleware `/api/agent-city`). No consulta Prisma. `presence` no.
