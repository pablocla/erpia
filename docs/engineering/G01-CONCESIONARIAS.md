# G-01 (CLV-08) — Concesionarias: alta rápida, fotos y documentos legales

Rama: `feat/g01-concesionarias`. Sin cambios de schema ni migraciones.

## Qué se agregó
| Pieza | Archivo |
|---|---|
| Wizard de 2 pasos mobile-first (propio/consignación → motor, chasis, legajo, fotos) | `components/concesionaria/vehiculo-form-dialog.tsx` |
| Subida de fotos (≤ 10 por unidad, JPG/PNG/WebP por firma binaria, ≤ 4 MB) | `app/api/concesionaria/vehiculos/[id]/fotos/route.ts`, `lib/concesionaria/fotos-{config,storage}.ts`, `lib/concesionaria/foto-resize.ts` |
| PDF contrato de consignación | `GET /api/concesionaria/vehiculos/[id]/pdf-consignacion` |
| PDF boleto de compraventa | `GET /api/concesionaria/vehiculos/[id]/pdf-boleto` |
| Modelo / render / datos de los PDFs | `lib/concesionaria/documentos-legales{,-pdf,-data}.ts(x)` |
| Botones de descarga + WhatsApp | `app/dashboard/concesionaria/page.tsx` |

## Decisiones
- **Metadata sin schema**: los campos nuevos (`consignacionPlazoDias`, `precioMinimo`, `gastosACargo`) viven en el JSON de la ficha (`NicheMovimiento` categoría `ficha_vehiculo`). `motor`, `chasis`, `consignanteDni` y `fotos` ya se persistían; ahora el wizard los carga. `fotos` se limita a 10 en `normalizeFichaMeta`.
- **Fotos**: el repo no tenía upload real (ni `@vercel/blob`). Se reutiliza la config de Supabase Storage ya presente (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, bucket `SUPABASE_FOTOS_BUCKET` o `SUPABASE_DOCS_BUCKET`/`docs`). Claves `concesionaria/{empresaId}/{vehiculoId}/{uuid}.ext`. Sin esas env vars la ruta responde 503 `STORAGE_NO_CONFIGURADO`. **El bucket tiene que permitir lectura pública** (las URLs van a MeLi Autos y a la vitrina). El cliente redimensiona (1600 px, JPEG 0.82) antes de subir y manda bytes crudos (no multipart) por el límite de body de Vercel.
- **Aislamiento**: todas las rutas usan `getAuthContext` + `whereEmpresa`; unidad de otra empresa ⇒ 404 sin leer ni generar nada.
- **Contrato de consignación**: 409 si la unidad no está marcada como consignación. Con datos o legajo incompletos igual genera el PDF: cada faltante aparece como `(completar)`, el legajo se muestra ítem por ítem (`[ SI ]`/`[ NO ]`) y hay un recuadro "PENDIENTES ANTES DE FIRMAR". Comisión/excedente: la comisión se calcula sobre el precio final de venta (misma lógica que `calcularLiquidacionConsignacion`); no se inventa otro reparto.
- **Boleto**: requiere una operación `venta` registrada (una reserva sola ⇒ 409 `SIN_VENTA`). Si la operación es en USD, el tipo de cambio es el último `USD_OFICIAL` (venta) de `CotizacionAutomatica`, con fecha y fuente impresas; si no hay cotización, queda `(completar)` y se avisa. El sistema no guarda el TC pactado en la operación.
- **WhatsApp**: link `wa.me` con mensaje prearmado al consignante/comprador. No adjunta el PDF (WhatsApp Web no lo permite por URL): se descarga y se adjunta a mano. No hay link público de firma.
- Los PDFs llevan la leyenda "modelo de plantilla — revisar con asesor legal". El texto legal no lo validó nadie del equipo legal.

## Residuales
- Fotos huérfanas: si se quita una foto del wizard, la URL sale de la ficha pero el objeto queda en el bucket.
- Falta el link de firma remota / firma digital (fuera del alcance del handoff).
- Un contador de fotos del bucket sobre la carpeta (list) cuenta objetos, no URLs de la ficha.
