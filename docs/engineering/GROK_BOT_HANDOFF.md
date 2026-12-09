# Handoff Técnico para Grok Bot — Faltantes y Mejoras de Alto Impacto (Claver ERP)

> **Propósito:** Documento accionable para que Grok Bot ejecute código TS/TSX, rutas API y tests Vitest sobre lo que **todavía falta o se puede potenciar**, sin pisar ni rehacer el trabajo ya mergeado en `main`.  
> **Commits base de referencia en `main`:** `34a01e6` (P0 seguridad, precios 3-dic, MP IVA/dunning, signup WhatsApp/Google, market AR, redirects 301, permisos cajero) y `62ebe11` (demos auto-curables, rate-limit Postgres, checklist pre-pauta, `/tasar` + placa 9:16, cobro de saldo en Oficios).  
> **Regla madre de colaboración:** Consultar `docs/engineering/ASSIGNMENT.md` y mantener trazabilidad multi-tenant (`getAuthContext` + `whereEmpresa`).

---

## 0. Qué YA está resuelto en `main` (NO rehacer ni revertir)

Antes de tocar cualquier archivo, verificá estos puntos ya implementados:

- **`CLV-00` (Seguridad residual cerrada):** `lib/ot/ot-service.ts` valida estados con `OT_ESTADOS_VALIDOS` y muta con `updateMany({ where: { id, empresaId, activo: true } })`; `lib/historia-clinica/historia-clinica-service.ts` exige `empresaId` en `obtenerPaciente`.
- **`CLV-01` (SSOT precios tabla 3 de diciembre):** `lib/comercial/precios.ts` es la fuente única (`piso: 20_000`, `starter: 29_900`, `packBar: 34_900`, `pro: 49_900`, `omnicanalTotal: 84_800`, `setup: 50_000`, anual `* 10`). **No bajar estos valores ni volver a `$10.000` / `$12.900`.**
- **`CLV-02` (Mercado Pago):** `lib/billing/mercadopago-subscription.ts` cobra `neto * 1.21` (`calcularMontoConIva`), resuelve `external_reference` cuando `mpSubscriptionId` aún no está guardado, deduplica webhooks en `ParametroFiscal` (`mp_wh_ultimo_evento`) y da 5 días de gracia (`billing_grace_until`) ante `paused`.
- **`CLV-03` (Registro mobile Email + Google):** `app/login/register/page.tsx`, `app/api/auth/signup/route.ts`, `app/api/auth/google/route.ts` y `lib/auth/whatsapp-normalize.ts` exigen WhatsApp normalizado `+54 9`, capturan UTMs/`fbclid`/`gclid`, muestran una sola contraseña y validan `acceptTerms: z.literal(true)`.
- **`CLV-04` (Demos y rate limit):** `lib/hospitalidad/comanda-mesa-service.ts` auto-siembra `bar-demo`; `app/api/public/agencia/[empresaId]/route.ts` soporta `/agencia/demo` con 8 vehículos en `industry-demo-seeds.ts`; `lib/auth/rate-limiter-db.ts` persiste rate-limit en Postgres para `/api/onboarding/industry-demo`.
- **`CLV-05` (Market AR, redirects y checklist pre-pauta):** `middleware.ts` y `lib/i18n/request-market.ts` fuerzan `"ar"` en `.com.ar`/`.ar`; `CommandPalette` no renderiza HTML deslogueado; existen redirects permanentes en `/precios`, `/registro`, `/contacto`, `/rubros`, `/checkout`; `app/sitemap.ts` excluye `agent-city`/`protheus` e incluye `/tasar`; `/claver-cloud` muestra `<PreAdsChecklistCard />` alimentado por `/api/go-live/status`.
- **`CLV-06` base (Permisos cajero):** `lib/auth/permisos-guard.ts` (`requirePermiso`) aplicado en `POST` de `/api/pos/anular-venta`, `/api/pos/devolucion`, `/api/pos/cierre-z` y `/api/caja/movimientos`.
- **`CLV-07` base y `CLV-09` base:** `/tasar` + `/api/public/tasar` + generador de placa PNG 1080×1920 ya funcionan; `registrarCobroSaldoTrabajo` y `POST /api/oficios/trabajos/[id]/cobrar-saldo` + UI en `/dashboard/oficios/[id]` y `/p/trabajo/[token]` ya están operativos.

### Guardrails no negociables
1. **NO modificar `vercel.json`**: debe seguir siendo `{}` (incompatibilidad con crons en Vercel Hobby).
2. **NO depender de migraciones Prisma interactivas en runtime**: si falta persistir metadatos simples por empresa sin cambiar el schema de producción, usar `ParametroFiscal` (`empresaId`, `clave`, `pais`), `NicheMovimiento` o `LogActividad` tal como ya hacen los servicios existentes.
3. **No tocar copy de precios** fuera de `lib/comercial/precios.ts`.
4. Toda ruta privada nueva bajo `app/api/` debe usar `getAuthContext()` + `whereEmpresa()`.

---

## 1. Bloque 1 — Faltantes Críticos de Producto y Monetización (Prioridad Alta)

### `G-01` (`CLV-08`) · Concesionarias: Wizard Propio vs. Consignación, fotos móviles y PDFs legales
- **Brecha actual:** Hoy `components/concesionaria/vehiculo-form-dialog.tsx` pide URLs de fotos pegadas a mano línea por línea y no expone campos clave como `consignanteDni`, `motor` y `chasis` en un alta guiada móvil; tampoco existen PDFs legales de contrato de consignación ni boleto de compraventa.
- **Qué construir:**
  1. Refactorizar `components/concesionaria/vehiculo-form-dialog.tsx` en un **wizard de 2 pasos mobile-first**:
     - *Paso 1:* Selector visual **¿Auto Propio de Reventa o A Consignación?** + patente, marca, modelo, año, km, precio toma/salón (ARS/USD) y datos de consignante (`consignanteNombre`, `consignanteTelefono`, `consignanteDni`, `comisionPct`).
     - *Paso 2:* Inputs reales de `motor`, `chasis`, checklist de legajo (08, título, cédula, verificación policial, libre deuda, VTV) y **carga directa de hasta 10 fotos desde cámara/galería** (Storage/endpoint de upload existente o nuevo endpoint autenticado de subida con resize/validación MIME/tamaño) guardando las URLs en `ficha.fotos`.
  2. Crear rutas PDF con `@react-pdf/renderer` (ya instalado en `package.json`, seguir patrón de `app/api/fumigacion/certificado/[otId]/route.tsx`):
     - `GET /api/concesionaria/vehiculos/[id]/pdf-consignacion` (plazo, precio mínimo USD/ARS, comisión/excedente, gastos a cargo, estado del 08 y alertas de legajo incompleto).
     - `GET /api/concesionaria/vehiculos/[id]/pdf-boleto` (datos completos del vehículo con motor/chasis, comprador/vendedor, precio y tipo de cambio si es USD).
  3. Botones de descarga y envío por link de WhatsApp en `app/dashboard/concesionaria/page.tsx`.
- **Criterio de aceptación (DoD):**
  - Test Vitest que verifique aislamiento multi-tenant (`empresaId`) en las 2 rutas PDF, generación de PDF válido (`application/pdf` > 1 KB) incluso con legajo incompleto marcando los ítems faltantes, y persistencia de `motor`, `chasis`, `consignanteDni` y `fotos` en `ConcesionariaService`.

---

### `G-02` (`CLV-11`) · Factura A/B automática de Claver al suscriptor
- **Brecha actual:** En `CLV-02` se corrigió el cobro en Mercado Pago para incluir el IVA 21% (`neto * 1.21`), pero `lib/billing/facturacion-suscripcion.ts` **solo liquida comisiones de afiliados** (`registrarComisionesPorPago`). Si un cliente Responsable Inscripto paga con IVA incluido y no recibe su Factura A/B en `/dashboard/mi-plan`, reclama en el primer mes.
- **Qué construir:**
  1. En `/dashboard/mi-plan` (y su backend de checkout en `lib/billing/billing-checkout-service.ts`), validar/capturar antes de redirigir a Mercado Pago: **CUIT (`XX-XXXXXXXX-X`)**, **Razón Social** y **Condición frente al IVA** (`RI`, `Monotributo`, `Exento`, `CF`) de la empresa suscriptora.
  2. Al confirmarse `status === "authorized"` en `handleMercadoPagoWebhook` (`lib/billing/mercadopago-subscription.ts` → `onSuscripcionPagada`), disparar la emisión/encolado de **Factura A** (si es RI) o **Factura B** (resto) desde la cuenta emisora de Claver configurada por env vars, guardando referencia fiscal descargable en `ParametroFiscal` / tabla de comprobantes.
  3. Mostrar tabla `"Mis comprobantes de suscripción"` en `/dashboard/mi-plan` con descarga PDF / vista imprimible.
- **Criterio de aceptación (DoD):**
  - Test Vitest cubriendo: checkout bloqueado o solicitando CUIT/condición IVA si faltan datos fiscales mínimos cuando el suscriptor pide Factura A; webhook `authorized` registrando comprobante A vs. B según condición IVA; descarga/listado scoped a `auth.empresaId`.

---

### `G-03` (`CLV-06` Fase 2) · Tope `descuentoMaxPct`, PIN de supervisor, auditoría y gate CI
- **Brecha actual:** Ya protegimos `anular-venta`, `devolucion`, `cierre-z` y `caja/movimientos` con `requirePermiso`, pero aún falta:
  1. Enforzar en el servidor el límite `descuentoMaxPct` definido en `lib/auth/roles.ts` (ej. cajero máx. 10%, gerente máx. 20%, vendedor_ruta máx. 15%) al crear ventas o aplicar descuentos en POS/facturación.
  2. Soportar flujo de **autorización por PIN de supervisor** cuando un cajero intenta aplicar un descuento mayor al tope o realizar una excepción autorizada.
  3. Registrar toda anulación, devolución, cierre Z, movimiento de caja y override de descuento con usuario, rol, monto, descuento% y motivo en `logs_actividad`.
  4. Agregar/actualizar el script de verificación en CI (por ejemplo `scripts/audit-api-guards.ts` o test en Vitest) para que falle el build si cualquier route handler bajo `app/api/pos/` o `app/api/caja/` omite `getAuthContext`/`withAuthAndTenant` o `requirePermiso`.
- **Criterio de aceptación (DoD):**
  - Test Vitest: `cajero` aplicando descuento `30%` sin PIN → `403`; con PIN válido de `dueno`/`gerente` del mismo tenant → `200`/`201` + fila escrita en `logActividad`. Script/test de auditoría de rutas en verde.

---

### `G-04` (`CLV-10`) · Panel B2B2B del Estudio Contable
- **Brecha actual:** Existe lógica base en `lib/contador/multi-empresa-service.ts`, pero falta completar el tablero multi-cliente para estudios contables (canal de adquisición 10–30 cuentas cada uno).
- **Qué construir:**
  1. Flujo de invitación/autorización consentida: el estudio envía link de vinculación y el dueño de la pyme acepta con un clic (nunca acceso implícito ni cross-tenant).
  2. En `/dashboard/contador`: listado de clientes vinculados con **semáforo operativo** (CAE pendientes/rechazados, comprobantes del mes, vencimiento trial/plan).
  3. Botón de **exportación Libro IVA Ventas / Compras** por empresa cliente autorizada + widget de **comisiones acumuladas de partner** en el mismo panel.
- **Criterio de aceptación (DoD):**
  - Test Vitest estricto de aislamiento: un estudio no autorizado sobre `empresaB` recibe `403` tanto al leer métricas como al exportar Libro IVA; solo ve la empresa tras aceptación explícita.

---

## 2. Bloque 2 — Mejoras PLG de Viralización y Conversión (Quick Wins)

### `G-05` (`CLV-07` Polish) · QR dentro de la placa 9:16, `?q=` en `/tasar` y evento Meta Pixel
- **Faltante concreto sobre lo ya creado en `app/tasar/page.tsx`:**
  1. Leer querystring `?q=gol+2018` o `?marca=...&modelo=...&anio=...` al montar `/tasar` y disparar la tasación automáticamente si viene completo (`curl /tasar?q=gol+2018` / link compartible).
  2. Dibujar un **código QR escaneable apuntando a `https://claver.com.ar/tasar`** dentro del `<canvas>` 1080×1920 de `generarPlaca916Png` (se puede usar librería liviana como `qrcode` o SVG/matrix canvas puro sin dependencias pesadas).
  3. Disparar `trackMetaEvent("ViewContent", { content_name: "tasador" })` al montar `/tasar` y `Lead` al completar una tasación.
  4. Permitir configurar margen de toma por query/UI (default 17%) para agencias que trabajan otro spread.

### `G-06` (`CLV-09` Polish) · Link Mercado Pago de saldo en portal público + Caja + Referido `?ref=`
- **Faltante concreto sobre lo ya creado en Oficios:**
  1. Crear `POST /api/oficios/publico/[token]/pagar-saldo` (análogo a `pagar-sena`) para que el cliente final pague el saldo pendiente desde `/p/trabajo/[token]` con Mercado Pago + confirmación por webhook/paymentId.
  2. En `registrarCobroSaldoTrabajo` (`lib/oficios/oficios-service.ts`), si la empresa tiene una `Caja` en estado `"abierta"`, registrar automáticamente el `MovimientoCaja` (`tipo: "ingreso"`, concepto `"Saldo Oficio #N"`, `medioPago`) y actualizar la `CuentaCobrar` asociada si existiera.
  3. En el footer de `app/p/trabajo/[token]/page.tsx`, pasar `?ref=${trabajo.empresaId}` en el enlace `"¿Sos técnico, electricista o instalador? Cotizá gratis →"` (`/login/register?activar=oficios&ref=...`) para atribuir referidos virales de técnico a técnico.

### `G-07` · Herramienta imán gratuita `/calcular-precio` ("¿Cuánto cobro?")
- **Por qué suma:** Imán de tráfico orgánico/TikTok sin costo de backend para comercios y oficios argentinos que pierden margen por comisiones MP, IVA e IIBB.
- **Qué construir:**
  - Página pública `/calcular-precio` (y enlace en `app/sitemap.ts` + footer): cálculo en vivo desde neto deseado o precio final → desglose IVA (21% / 10.5%), arancel Mercado Pago (acreditación inmediata vs. 14 días), retención IIBB configurable y margen real, con botón `"Mandar resumen por WhatsApp"` y CTA a `/login/register?activar=pos.core`.

### `G-08` · Prueba visual de producto en portada (`components/marketing/claver-direct-home.tsx`)
- **Brecha actual (`CLV-05` pendiente visual):** La landing comercial explica bien el producto pero no muestra capturas reales del dashboard ClearTrack ni un recorrido corto visual.
- **Qué construir:** Sección `"Mirá cómo se ve por dentro"` debajo del selector de rubros en `claver-direct-home.tsx` con 3 tabs/capturas optimizadas en `public/images/preview/` (POS mostrador, Tablero financiero, Agenda/Concesionaria) + link directo a probar cada demo sin registro.

---

## 3. Bloque 3 — Auditoría Técnica y Resiliencia de Integraciones

### `G-09` · Auditoría funcional y de seguridad en Inmobiliarias (`lib/inmobiliaria/` y `app/api/inmobiliaria/`)
- Hoy `/api/inmobiliaria` tiene contratos, cobro de alquiler, facturación mensual y portales, pero **no fue auditado en profundidad**.
- **Tarea:** Revisar aislamiento `empresaId` en todos los endpoints y servicios de inmobiliaria, verificar cálculo de actualización por ICL/IPC y agregar suite Vitest en `__tests__/inmobiliaria/`.

### `G-10` · Tests de contrato y resiliencia para AFIP CAEA, Mercado Libre y Tienda Nube
- Hoy la promesa de `Omnicanal ($84.800/mes)` y `CAEA offline` está sujeta a integración externa sin suite determinística completa de fallos/reintentos.
- **Tarea:** Auditar cola offline POS + emisión/rendición CAEA (`lib/afip/`) y sincronización bidireccional de stock/pedidos en Mercado Libre y Tienda Nube; agregar tests Vitest de idempotencia, reintentos ante timeouts y manejo de tokens expirados.

### `G-11` · Reducción gradual de deuda TypeScript pre-existente
- Al cierre de `62ebe11`, `npx tsc --noEmit` no reporta ningún error en los ~50 archivos de P0 y Tanda 2, pero el repositorio aún arrastra **53 líneas de errores TypeScript previos** en módulos no tocados.
- **Tarea:** Corregir esos errores por lote sin alterar lógica de negocio ni `prisma/schema.prisma`, hasta lograr `npx tsc --noEmit` en 0 errores para habilitar check estricto de `tsc` en CI.

---

## 4. Orden Sugerido de Ejecución para Grok Bot

| Orden | ID | Ticket | Impacto comercial / operativo |
|---:|---|---|---|
| 1 | `G-02` | `CLV-11` Factura A/B automática al suscriptor | Evita reclamos fiscales del mes 1 al cobrar IVA en MP |
| 2 | `G-01` | `CLV-08` Wizard Concesionarias + fotos + PDFs | Desbloquea ticket alto en el nicho #1 de pauta (Autos) |
| 3 | `G-03` | `CLV-06` Fase 2 descuentos/PIN supervisor/CI | Termina de cerrar control antifraude en caja para comercios |
| 4 | `G-05` | `CLV-07` Polish (`/tasar?q=` + QR en placa + Pixel) | Multiplica descargas y viralización en estados de WhatsApp/TikTok |
| 5 | `G-06` | `CLV-09` Polish (MP saldo + Caja + `?ref=`) | Cierra el loop viral y contable completo de Oficios |
| 6 | `G-04` | `CLV-10` Panel Estudio Contable B2B2B | Activa canal multiplicador (10–30 pymes por estudio) |
| 7 | `G-07` / `G-08` | Calculadora `/calcular-precio` + capturas en home | Mejora tasa de conversión en tráfico pago y orgánico |
| 8 | `G-09` / `G-10` / `G-11` | Auditoría Inmobiliaria, CAEA/ML/TN y `tsc` 0 | Robustez técnica previa a escalar volumen |

---

## 5. Prompt Listo para Pasar a Grok Bot

```text
Leé docs/engineering/GROK_BOT_HANDOFF.md y docs/engineering/ASSIGNMENT.md antes de empezar.
NO rehagas CLV-00..CLV-06 ni modifiques lib/comercial/precios.ts ni vercel.json.
Elegí el primer ítem abierto en orden de prioridad de docs/engineering/GROK_BOT_HANDOFF.md (empezando por G-02 / CLV-11 Factura A/B automática al suscriptor o G-01 / CLV-08 Concesionarias Wizard+PDFs).
Implementalo respetando getAuthContext + whereEmpresa, agregá tests Vitest determinísticos, verificá que npx tsc --noEmit no sume errores nuevos en los archivos tocados y reportá resultados reales de test + archivos tocados.
```
