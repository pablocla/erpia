# G-11 — tsc a cero errores

Rama `fix/g11-tsc-cero` desde origin/main `74d04f5`. Base: 19 errores TS en 10 archivos. Quedan 6, todos en `app/api/claver/marketplace/tareas/[id]/route.ts` (ver abajo).

| Archivo | Error | Arreglo | ¿Cambia runtime? |
| --- | --- | --- | --- |
| `app/api/integrations/route.ts`, `app/api/integrations/[slug]/route.ts` | zod infería `direccion`/`frecuencia` como `string`, incompatible con `SyncConfigForm` | `z.enum([...])` con los literales de `SyncDireccion`/`SyncFrecuencia` | Sí, mínimo: un valor fuera de la lista ahora da 400 en vez de guardarse. La UI solo ofrece esos valores. |
| `lib/i18n/request-locale.ts` (+ `app/layout.tsx`) | `getEffectiveLocale` importaba `i18nConfig`/`AppLocale` de `lib/config.ts` (legacy: `"es" \| "en"`), no de `lib/i18n` | Importa de `./config` y `./types` (`es-AR, es-MX, pt-BR, en-US`). En `layout.tsx` se quitó la comparación muerta `locale === "en"`. | **Sí — bug real:** con la config legacy, una cookie `NEXT_LOCALE=es-AR/es-MX/pt-BR/en-US` o el locale de la empresa nunca se aceptaba (caía al default `"es"`), y `<html lang>` salía `es`. Ahora se respeta. |
| `components/marketing/commercial-catalog-sections.tsx` | `SUB_SAAS_STATUS` no tenía `oculto` | Tipado `Record<SubSaasEstado, …>` + entrada `oculto` ("No publicado", igual que `sub-saas-landing.tsx`) | Solo si se renderiza una app `oculto` en esa tarjeta: antes `status` era `undefined` y rompía al leer `.className`. |
| `lib/comercial/sub-saas-catalog.ts` | `'a' is possibly 'null'` en type predicate | `Boolean(a)` → `a !== null` | No |
| `components/protheus-invest/partner-landing.tsx` | prop `off` inexistente en `ToggleRow` (espera `on`) | `on={false}` | No (antes `on` era `undefined` → mostraba "off") |
| `lib/legacy-bridge/adapters/claver-native.ts` | `source: string \| undefined` | `raw.source ?? "claver_db"` | Solo en la rama `default` de `queryClaverEntity` (entidad desconocida), que no devolvía `source`. |
| `lib/protheus-invest/tenant-url.ts` | `{ temaConfig: { not: null } }` inválido para Json | `Prisma.DbNull` | No (equivale a "no es NULL en DB") |
| `app/api/claver/marketplace/tareas/route.ts` | `t` implícitamente `any` (viene de `(prisma as any)`) | Anotación `t: TareaAnalistaRow` | No |

## Pendiente (requiere schema)
`app/api/claver/marketplace/tareas/[id]/route.ts`: 6 errores `Property 'marketplaceTareaAnalista' does not exist on PrismaClient`. La tabla `marketplace_tareas_analista` existe (migración `20260624120000_marketplace_tareas_analista`) pero el modelo no está en `prisma/schema.prisma`, así que el cliente generado no lo conoce. Arreglarlo requiere agregar el modelo al schema (prohibido en esta tanda) o castear `prisma as any` (prohibido). Otros servicios del marketplace ya usan `(prisma as any)`.