# GB-05 — Certificado de fumigación con QR y portal de Stripe

## Certificado

La orden de fumigación es `OrdenServicio` (`ordenes_servicio`). Tiene `empresaId`, cliente del sitio y `metadata` (`plaga`, `tipoServicio`, `sitio`, `direccionSitio`, `fechaVencimientoCertificado`). El modelo `OrdenTrabajo` (~línea 6153 del schema) es mantenimiento preventivo/correctivo: no guarda esa metadata ni el sitio, así que el certificado no lo usa.

El PDF que ya existía en `app/api/fumigacion/certificado/[otId]/route.tsx` se sigue generando ahí. Esta rama le suma la razón social y el CUIT de la empresa emisora, y el mismo QR que la pantalla.

Token en `lib/fumigacion/certificado-token.ts`, sin cambio de schema:

- payload `{ empresaId, otId, exp }` (`exp` en unix seconds, default 365 días)
- HMAC-SHA256 con `CERT_TOKEN_SECRET` o, si falta, `JWT_SECRET`
- formato `base64url(payload).base64url(firma)`, comparación timing-safe
- `verificarCertificadoToken` → `{ ok:true, payload }` o `{ ok:false, reason: "invalido" | "vencido" }`

La pantalla del dashboard (`/dashboard/fumigacion/certificado/[id]`) pide `GET /api/fumigacion/certificado/[otId]/vista` con `useAuthFetch`. Si la OT no es de la empresa, `findFirst({ where: { id, empresaId } })` no la ve y la API responde 404. El botón Imprimir llama a `window.print()`. El QR apunta a `/c/certificado/[token]`. El botón PDF baja el comprobante que ya genera la route existente (mismo helper de token).

`GET /api/public/fumigacion/certificado/[token]` no usa sesión. `/api/public/` ya está en `RUTAS_PUBLICAS`. Token inválido → 404. Vencido → 410. Válido pero la OT no está en esa empresa → 404. La respuesta solo tiene: `numero`, `fecha`, `tipoServicio`, `vigencia`, `estado`, `empresaNombre`, `domicilioServicio`.

La página pública es `app/c/certificado/[token]`. Muestra verificado, vencido o no encontrado.

El middleware no exige login en páginas que no sean `/claver-cloud` ni `/api`. Por eso no se agregó `/c/certificado` a la allowlist: abrirlo no abre el resto de `/c`. Si más adelante las páginas fuera de la allowlist pasan a pedir sesión, la excepción tiene que ser solo ese path.

## Portal de Stripe

`POST /api/stripe/portal` llama a `getAuthContext` (401 sin token). Solo entran los roles `dueno` y `administrador`, sin importar mayúsculas. `propietario` y `admin` no entran: `canManageUsers` los incluye y por eso no se usa. Otro rol → 403.

Si `STRIPE_SECRET_KEY` está vacío, responde 503 `{ error: "Stripe no configurado" }` también en development. No hay URL falsa.

`return_url` es `{origen}/dashboard/mi-plan`. El origen sale de `NEXT_PUBLIC_APP_URL` o, si no está, del request. Si el body manda una URL de otro origen, 400.

No hay `stripeCustomerId` en `Empresa`. `lib/stripe/billing-portal.ts` habla con la API REST (el paquete `stripe` no está en `package.json` y no reutiliza el mock de Checkout): `customers.search` por `metadata['empresaId']`, si falla o no hay match `customers.list` (hasta 100) filtrando esa metadata, y si tampoco está `customers.create` con el email de la empresa. Después `billing_portal.sessions.create`. El customer queda solo en Stripe.

Propuesta sin aplicar: `prisma/proposals/gb05-empresa-stripe-customer.sql` (`empresas.stripeCustomerId`).

## Residuales

- Hasta persistir `stripeCustomerId`, cada apertura puede crear un customer duplicado si search y el listado de 100 no lo encuentran.
- El portal de Stripe tiene que estar activado en el Dashboard; si no, la API de sessions falla y el route responde 502.
- El QR del PDF y el de la pantalla usan el mismo token, pero son dos renders (react-pdf y `qrcode` en el cliente).
- La vigencia del tratamiento (metadata) no es la misma que el vencimiento del enlace HMAC (365 días).
