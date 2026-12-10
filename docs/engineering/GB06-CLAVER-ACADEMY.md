# GB-06 — Claver Academy MVP

Rama: `feat/gb06-claver-academy-mvp`.

Academia multi-tenant para que un creador venda un curso con video de costo cero (YouTube oculto, Vimeo, Loom, Meet, Zoom o Daily) y, si más adelante hay claves, suba directo a Bunny Stream o Cloudflare Stream. El alumno entra con sesión o con magic link. La landing `/academia/demo-autos` se puede mostrar sin filas en la base.

## Qué queda en el repo

- Modelos `AcademyCurso`, `AcademyModulo`, `AcademyLeccion`, `AcademyMatricula`, `AcademyProgreso` en `prisma/schema.prisma`. El slug es único por empresa y único global, así `/academia/[slug]` no es ambiguo.
- SQL idempotente: `prisma/proposals/gb06-claver-academy/01-academy-tables.sql`. No se aplicó a Supabase desde esta rama.
- Video: `lib/academy/video-provider.ts`. Bunny firma SHA-256 (`tokenKey + videoId + expires`, 2 horas). Sin env, Bunny y Cloudflare responden 503 y no inventan una URL.
- Checkout ARS usa Mercado Pago y USD usa Stripe. Sin claves, 503. La referencia es `ACAD_{empresaId}_{matriculaId}`. El id del checkout se guarda como `checkout:{id}` para que el primer webhook (el id real del pago) acredite una sola vez.
- Webhooks: `lib/academy/activar-matricula-pago.ts` lo llaman Mercado Pago y Stripe antes de la conciliación de pedidos o de deudores. Pasa la matrícula a `activa`, suma una cuota, calcula la comisión del `referidoCodigo` y marca `listoParaFacturaArca` en ARS. No emite el comprobante.
- Paywall: `GET /api/public/academy/[slug]` no incluye la clave `videoRef` si `esPreview` es false. El player y `/play` exigen matrícula `activa` o un creador de la misma empresa. `pausada_mora` responde 402.
- UI: panel `/dashboard/academy`, landing `/academia/[slug]`, campus `/academia/[slug]/campus` con watermark del email cada 15 segundos.

## SQL en Supabase (1 minuto)

1. Supabase del proyecto → SQL Editor → New query.
2. Pegá `prisma/proposals/gb06-claver-academy/01-academy-tables.sql` y Run. Se puede volver a correr: usa `CREATE TABLE IF NOT EXISTS`.
3. En la máquina: `npx prisma generate` (ya está el schema en el repo).
4. Abrí `/academia/demo-autos`. La landing es virtual y no necesita filas. El checkout de ese slug responde 503 hasta que exista un curso `publicado` con el mismo slug.

No hace falta Bunny ni Cloudflare para el día 1.

## Variables

- Hoy, ninguna. YouTube, Vimeo, Loom, MP4 https y vivos https alcanzan.
- Bunny: `BUNNY_STREAM_API_KEY`, `BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_TOKEN_KEY`.
- Cloudflare: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_TOKEN`.
- Cobro: las mismas de Mercado Pago (ARS) y Stripe (USD) que ya usa el ERP.

## Auth

- Mutaciones del panel: `getAuthContext` vía `guardAcademy`, solo `dueno` o `administrador`, siempre con `empresaId`.
- Magic link (sin JWT): middleware abre solo `/api/academy/player`, `/api/academy/lecciones/` y `/api/academy/progreso`. El CRUD sigue exigiendo JWT.
- `/api/public/academy/` entra por el prefijo público `/api/public/`.

## Tests

`__tests__/academy/`: proveedor de video, paywall (el secreto de una clase paga no sale), checkout + webhook `ACAD_` idempotente con comisión del setter, y aislamiento de cursos/matrículas más la pausa por mora.

## Residuales

- El campus de `demo-autos` necesita un curso publicado y una matrícula. La landing no.
- La comisión se calcula en la activación y en el resumen. No hay una tabla de liquidación de afiliados.
- `listoParaFacturaArca` no llama a ARCA.
- El alta directa a Bunny no manda el AccessKey al navegador. Si el proveedor no devuelve `uploadURL`, la respuesta trae `videoId` y `uploadUrl: null`.
- No hay rate limit propio de academy en esta entrega.
