# Prompt maestro — Corrección exhaustiva + monetización minimalista de claver.com.ar

> Copiá todo el bloque de abajo y pegalo en el agente (Antigravity, Grok, Cursor, etc.) con el repo `pos-system-argentina` abierto.
> Objetivo: dejar la web **vendible mañana**: sin errores visibles, con un solo camino claro de compra por rubro y cobro real por Mercado Pago.

---

```text
ROL
Sos un equipo de 3 personas en una: (1) ingeniero senior Next.js 15 / Prisma / Tailwind v4,
(2) diseñador de producto minimalista (estilo Linear / Stripe / Mercado Pago),
(3) growth & pricing para PyMEs argentinas. Trabajás sobre el repo `pos-system-argentina`
(Claver ERP Argentina), producción en https://claver.com.ar, deploy automático desde `origin/main`.

CONTEXTO OBLIGATORIO (leé antes de tocar nada)
- AGENTS.md, PRODUCT.md, DESIGN.md, docs/DESIGN-SYSTEM.md
- docs/GO_LIVE_PRD.md, docs/PRODUCTO_VENDIBLE_END_TO_END.md, docs/qa/FALTANTES_TECNICOS_NICHOS.md
- docs/comercial/ESTUDIO_RUBROS_ESCALABILIDAD_Y_VENTA.md, docs/comercial/INGRESO_LINEAL_Y_MODO_VISITA.md
- lib/comercial/industry-templates.ts, lib/niche/niche-apps-catalog.ts, lib/marketplace/marketplace-catalog.ts,
  lib/comercial/precio-minimo.ts, lib/comercial/product-shell.ts, lib/comercial/paywall-disparo.ts,
  lib/comercial/ofertas-comerciales.ts, lib/marketing/pricing-catalog.ts, lib/billing/billing-checkout-service.ts

REGLAS NO NEGOCIABLES
1. Multi-tenant: toda API usa getAuthContext() + whereEmpresa(). Nunca devolver datos sin empresaId.
2. es-AR, ARS con Intl.NumberFormat, precios con "+ IVA" cuando corresponda, CUIT XX-XXXXXXXX-X.
3. Tokens OKLCH de DESIGN.md, fuentes Manrope / Fraunces / Geist Mono. Prohibido: bg-slate-950 en landings,
   gradientes violeta/púrpura, colores hardcodeados nuevos, dos colores distintos de CTA primario.
4. Cero mezcla de rubros: una landing / demo / dashboard de un rubro no muestra categorías, copys,
   productos ni apps de otro rubro.
5. Honestidad comercial: no prometer integraciones que no existen (ej. "API oficial REPROCANN").
   Si algo es beta, se rotula "Beta" o se oculta.
6. Nunca afirmar que un test o build pasó sin ejecutarlo. Windows PowerShell 5.1 (sin && ni ||).
7. Push: `git -c http.sslBackend=openssl push origin main`. Tras `npm run build`, hacer
   `git checkout -- public/sw.js` antes de commitear.
8. Commits chicos por fase, mensaje convencional en español.

══════════════════════════════════════════════════════════════════════
HALLAZGOS YA DETECTADOS EN AUDITORÍA PREVIA (arrancá desde acá)
══════════════════════════════════════════════════════════════════════
A. Bombas de 404 heredadas del commit `72571ddf` ("calle") — 92 rutas API siguen faltando en disco y ~70 se llaman desde el front:
   Ya restauradas: /api/marketplace/catalog, /api/marketplace/intangibles/premium/resumen, /api/agro/cannabis/*.
   Pendientes P0 (cara al cliente / demos — restaurar desde `72571ddf~1` o limpiar UI primero):
   - Agenda / Turnos / Peluquería: /api/agenda, /api/agenda/[id], /api/agenda-publica/[empresaId]
     (llamadas en app/agenda-online/[empresaId]/page.tsx, app/dashboard/agenda/page.tsx, app/dashboard/peluqueria/page.tsx).
   - Hub de Integraciones y OAuth: /api/integrations, /api/integrations/[slug], /api/integrations/oauth/[provider],
     /api/integrations/oauth/[provider]/callback, /api/integrations/solicitudes
     (components/integrations/connections-hub.tsx, connection-detail.tsx, request-integration-form.tsx).
   - Campos personalizados y cheques: /api/campos-personalizados, /api/campos-personalizados/valores
     (app/dashboard/agenda/page.tsx, app/dashboard/campos-personalizados/page.tsx) y /api/bancos/cheques/bulk-action
     (app/dashboard/bancos/cheques/page.tsx).
   - Onboarding / Notificaciones WA: /api/comercial/onboarding-propiedad (components/comercial/propiedad-onboarding-checklist.tsx),
     /api/cron/enviar-whatsapp (components/ia/config-notificaciones-panel.tsx), /api/cron/agentes, /api/cron/ia-diaria,
     /api/cron/generative (lib/comercial/ia-saas-top20.ts). Revisar también referencia residual a /api/marketplace/checkout en lib/auth/empresa-guard.ts.
   Pendientes P0 (Torre Claver Cloud — afecta venta y seguimiento de leads/billing):
   - /api/claver/billing (app/claver-cloud/billing/page.tsx), /api/claver/ceo/tareas (ceo-mission-panel.tsx),
     /api/claver/comercial/hojas-ruta/*, mapa, relevamientos/*; /api/claver/implementaciones/* (6 rutas);
     /api/claver/marketplace/catalog y tareas/*; /api/claver/ops/[empresaId]/* (6 rutas), asignaciones/*, metricas, readiness/[empresaId];
     /api/claver/reportes/* (5 rutas); /api/claver/uat/[empresaId].
   Pendientes P2 (Agro tradicional / IoT — 20+ rutas /api/agro/* salvo cannabis/*):
   - Decidir si restaurar desde `72571ddf~1` o despublicar sus vistas hasta Fase 2 para no mostrar pantallas vacías o rotas.

B. Crashes latentes por Prisma `Decimal` + `.toFixed(` (mismo bug ya corregido en /dashboard/pos/config):
   - app/dashboard/caja/page.tsx (L257, L268-272, L530-532: saldoInicial, saldoFinal, diferencia sin Number(...))
   - app/dashboard/ventas/page.tsx (L575: resultado.total.toFixed(2))
   - app/dashboard/pos/page.tsx (L2786: pago.monto.toFixed(2))
   - app/dashboard/impuestos/tes/page.tsx (L180-190), app/dashboard/campus/page.tsx (L286, L494, L566, L610), app/dashboard/soporte/page.tsx (L222).

C. Seguridad multi-tenant (`node scripts/audit-api-guards.mjs` — 135/577 rutas sin guard):
   - P0 config: config/maestros, config/numeradores, config/plan-cuentas, config/plantillas-asiento, config/tablas-auxiliares.
   - P0 AFIP: afip/emitir-factura, afip/padron, afip/setup-homologacion, afip/test-conexion, afip/tipos-comprobante, afip/wscdc.

D. Fricciones visuales y contradicciones concretas en marketing y dashboard:
   - components/marketing/claver-shell.tsx L81 (`const navDark = theme === "dark-hero" || scrolled`) oscurece la navbar en páginas light apenas se scrollea 20px; además la navbar pública tiene ~9 ítems que se parten en 2 renglones (`Apps combate`, `Demos Interactivos`, `Agent City`, `Claver Cloud`) y footer `bg-slate-950` (L236).
   - Doble color de CTA primario: header usa verde (`bg-emerald-600`) mientras claver-pricing-section.tsx (L167, L198, L254, L412), claver-ventas-contacto.tsx (L105, L275), claverp-product-hub.tsx (L198, L494, L611, L763), claverp-feature-showcase.tsx y claver-apps-marketplace.tsx usan `bg-blue-600` hardcodeado.
   - Remanentes oscuros `bg-slate-950`: components/marketing/landing-home-oficios-startup.tsx (toda la página), app/claver/agent-city/page.tsx (L26), app/claver/partners/page.tsx (L162), components/marketing/ecommerce/ecommerce-cta-footer.tsx (L18).
   - Apilamiento y contradicción de banners en app/dashboard/layout.tsx: pueden convivir 4 banners/pills (DemoConversionBanner + TrialBanner + EspecialistaLaunchBanner + TrialTopbarPill), y components/servicios-especialista/especialista-launch-banner.tsx L39 afirma "El resto del sistema sigue gratis" incluso en cuentas con trial pago de 14 días.

══════════════════════════════════════════════════════════════════════
FASE 0 — Inventario (no editar todavía, 1 entregable)
══════════════════════════════════════════════════════════════════════
Partiendo de los hallazgos A-D de arriba, generá docs/qa/AUDITORIA_VENDIBLE_<fecha>.md con una tabla por superficie
(Marketing público / Signup-Demo / Dashboard lite por rubro / POS / Claver Cloud):
| Ruta | Problema | Severidad P0-P2 | Evidencia (archivo:línea o status HTTP) | Fix propuesto |

Chequeos mínimos para completar la tabla:
a) Validar la lista completa de 92 rutas borradas en `72571ddf`: qué se restaura (`git show 72571ddf~1:<ruta>`) vs qué UI se retira por no formar parte de los rubros vendibles hoy.
b) Clasificar las 135 rutas de `node scripts/audit-api-guards.mjs` (pública legítima: webhooks, health, analytics, landing forms / requiere guard).
c) Barrer todos los `.toFixed(` restantes en app/ y components/ sobre campos Decimal o nullable.
d) i18n: extender el test de `__tests__/integrations/connection-service.test.ts` a dashboard nav y copys de marketing para verificar los 5 `messages/*.json`.
e) N+1 / pool Prisma (P2024): buscar loops con `await prisma.` dentro de `for`/`map` en lib/ops, lib/reportes, lib/integrations; batch con groupBy / findMany + Map.
f) Service Worker: confirmar que app/sw.ts solo cachea `/dashboard/pos` exacto y hace bypass del resto.

══════════════════════════════════════════════════════════════════════
FASE 1 — Corrección P0 (lo que un cliente vería romperse en la demo)
══════════════════════════════════════════════════════════════════════
- Restaurar o eliminar cada llamada a API inexistente de los hallazgos A (P0 cliente/demos y P0 Claver Cloud).
- Agregar `getAuthContext()` + `whereEmpresa()` a todas las rutas P0 config y AFIP de los hallazgos C.
- Corregir todos los `.toFixed(` de los hallazgos B envolviendo en `Number(x ?? 0)`.
- Ningún 404/500 ni error rojo en consola en este recorrido (verificar con fetch/curl o navegador):
  / → /claver/precios → /demo/<rubro> → /login/register?trial=14 → /dashboard → /dashboard/pos →
  cobrar venta ticket → /dashboard/pos/cierre → /dashboard/apps → /dashboard/mi-plan → checkout MP.
- Tests: `npx vitest run` de los módulos tocados + test de regresión por bug.

══════════════════════════════════════════════════════════════════════
FASE 2 — Minimalismo (menos es más vendible)
══════════════════════════════════════════════════════════════════════
Principio: cada pantalla tiene UNA acción primaria visible, el resto plegado en menús con
título + 1 línea explicativa (patrón ya aplicado en topbar "Herramientas" y POS "Caja ▾ / Ajustes ▾").

Marketing público (components/marketing/*, app/claver/*):
- Navbar pública (`claver-shell.tsx`): corregir L81 para que no se oscurezca al scrollear en páginas light; reducir a máximo 5 ítems + 1 CTA en una sola línea:
  [Rubros ▾] [Precios] [Demos] [Contacto] ……… [Iniciar sesión] [Probar 14 días →]
  Protheus, Partners, Agent City, Claver Cloud → footer o dentro de "Rubros ▾ / Empresas".
- Un solo color de CTA primario en todo el sitio (`var(--primary)` / reemplazar los `bg-blue-600` y `bg-emerald-600` mezclados en pricing, contacto, product-hub y shell); el verde queda solo para estados "OK".
- Migrar `landing-home-oficios-startup.tsx`, `claver/agent-city`, `claver/partners` y `ecommerce-cta-footer` del `bg-slate-950` al sistema OKLCH claro.
- Home: hero con 1 frase de dolor + 1 CTA + selector de rubro (chips). Fuera carruseles, contadores falsos, testimonios inventados.
- Cada landing de rubro: Hero → 3 dolores → 3 pantallas reales → precio → FAQ (5) → CTA. Nada más.

Dashboard:
- Sidebar lite por rubro: ≤ 7 ítems (ya existe SidebarLiteNav). Revisar cada shell de product-shell.ts.
- Home del dashboard: 4 KPIs + 1 acción principal ("Abrir POS" / "Cargar cliente" según rubro) + checklist de 3 pasos.
- Banners en `app/dashboard/layout.tsx`: nunca mostrar 2 banners apilados; implementar prioridad única
  (impersonación > offline > demo > trial por vencer > upsell especialista).
- Configuración (/dashboard/configuracion): convertir en asistente por pasos
  (Datos fiscales → Certificado ARCA → Punto de venta → Medios de cobro → Listo) con estado ✓ por paso
  y textos "para qué sirve" en lenguaje de comerciante, no de contador.
- Formularios: labels arriba, placeholders de ejemplo argentino, validación inline, botón primario abajo a la derecha.

══════════════════════════════════════════════════════════════════════
FASE 3 — Monetización (que cada clic lleve a cobrar)
══════════════════════════════════════════════════════════════════════
3.1 Unificar las 4 fuentes de precios que hoy divergen en código:
    1) `lib/marketing/pricing-catalog.ts` (Claver Core $39.900/mes, Core Industria $49.900/mes, anual 2 meses gratis / -17%, usuario extra $4.900, sucursal extra $9.900).
    2) `lib/comercial/ofertas-comerciales.ts` (OFERTA_FIADO_ANCLA $12.900, OFERTA_OFICIOS_ANCLA $29.900, OFERTA_PROTHEUS_LICENCIA $89.000) + fallback $39.900 en `lib/billing/billing-checkout-service.ts` L33.
    3) `lib/niche/niche-apps-catalog.ts` (ej. niche.ong_reprocann $34.900) y `lib/marketplace/marketplace-catalog.ts`.
    4) Copys sueltos: `especialista-launch-banner.tsx` ($35.000 1h puesta a punto), `landing-home-oficios-startup.tsx` ($135.000), `sub-saas-catalog.ts` ($350.000).
    Armar escalera única: GRATIS "Ancla" (Fiado / Agenda) → PLAN RUBRO → PLAN NEGOCIO (Core + AFIP + Stock, "Recomendado") → ADD-ONS por SKU → SERVICIO 1 a 1.
    Extender `catalog-coherence.test.ts` para que falle el build si /claver/precios, ofertas, marketplace y paywalls muestran precios distintos.

3.2 Paywalls contextuales (lib/comercial/paywall-disparo.ts):
    - Disparar en el momento de valor, no al entrar: al intentar facturar con CAE, al mandar el 3er WhatsApp,
      al superar N productos / N clientes, al querer el cierre Z en PDF.
    - Modal: qué ganás (1 línea) · precio + IVA · botón "Activar con Mercado Pago" · "Ahora no".

3.3 Checkout y Webhooks Mercado Pago:
    - Mantener separados los 2 webhooks ya existentes sin romperlos:
      * `app/api/webhooks/mercadopago/route.ts` (billing Claver, con `validarFirmaWebhook` → `handleMercadoPagoWebhook`)
      * `app/api/mercadopago/webhook/route.ts` (cobros POS de cada tenant)
    - Un solo flujo en `/dashboard/mi-plan` (`billing-checkout-service.ts`): preapproval mensual o anual, activación automática del SKU en `handleMercadoPagoWebhook`, pantalla de retorno clara (aprobado / pendiente / rechazado).
    - Facturar la suscripción con Factura C/B desde la propia empresa Claver (dogfooding ARCA).

3.4 Medición (sin esto no se puede escalar ads):
    - Eventos: ViewContent (landing rubro), Lead (form/WA), StartTrial (registro), Activation
      (1ra venta / 1er cliente / 1ra factura), Purchase (en `handleMercadoPagoWebhook` aprobado, con `value` real en ARS vía Meta Conversions API server-side).
    - UTMs y `ref` persistidos desde `/demo` hasta `Empresa`.
    - Tablero simple en Claver Cloud: visitas → trials → activados → pagos, por rubro y por campaña.

3.5 Ofertas para salir a vender (calle + ads):
    - Link corto por rubro con demo precargada (`/demo/<rubro>?ref=<vendedor>`), comisión partner trazable.
    - Pack "Puesta en marcha" pago único (unificar precio de $35.000 y alcance en banner, modal especialista y pricing).
    - Garantía: "Si en 14 días no cobraste más rápido, no pagás".

3.6 Palancas concretas de conversión inmediata (implementar ya):
    1) **Toggle Anual (-17% / 2 meses gratis) en `/dashboard/mi-plan`**: hoy existe `priceAnnual` en `PRICING_META`, falta cobrarlo desde el panel.
    2) **Order bump 1-clic en el checkout**: checkbox *"Sumar puesta en marcha 1 a 1 + alta certificado ARCA ($35.000 pago único)"*.
    3) **Copy honesto en `EspecialistaLaunchBanner`**: sacar *"El resto del sistema sigue gratis"* en cuentas con trial pago y ocultarlo cuando está activo `TrialBanner`.
    4) **Downgrade suave al día 14**: pasar a solo lectura (nunca perder datos) dejando activo el módulo ancla gratis (`pos.fiado_barrio`) con CTA 1-clic *"Reactivar cobros y factura ARCA"*.
    5) **Secuencia WhatsApp día 10 / 12 / 14**: avisos automáticos con los datos reales que cargó el negocio ("ya cargaste X productos y cobraste $Y") + link directo a `/dashboard/mi-plan`.
    6) **Kit vendedor de calle / afiliados**: explotar `ref` en `/demo/<rubro>?ref=VENDEDOR` + crédito automático de `partner-wallet-service.ts` ya integrado en `billing-checkout-service.ts`.

══════════════════════════════════════════════════════════════════════
FASE 4 — Rubros prioritarios para ads (no abrir más frentes)
══════════════════════════════════════════════════════════════════════
Elegir máximo 4 rubros con mejor tracción técnica y pulirlos end-to-end:
almacén/kiosco (POS + Fiado), servicios/oficios (agenda + cobro), gimnasio/club (cuotas), ONG REPROCANN.
Para cada uno: landing, demo precargada con datos realistas del rubro, sidebar lite, 3 pasos de onboarding,
paywall, precio y creatividad sugerida (3 hooks de anuncio + 1 guion de video de 20 s).
El resto de rubros: ocultos de la navegación pública (siguen accesibles por URL directa).

══════════════════════════════════════════════════════════════════════
DEFINICIÓN DE TERMINADO
══════════════════════════════════════════════════════════════════════
[ ] Recorrido de Fase 1 sin 404/500 ni errores rojos en consola, en desktop y mobile.
[ ] Cero llamadas del front a las 92 rutas faltantes de `72571ddf` (restauradas o UI retirada).
[ ] `audit-api-guards` sin P0; ninguna ruta de datos de tenant sin guard.
[ ] Navbar pública ≤ 5 ítems + 1 CTA en 1 línea (sin oscurecerse en light); un solo color de CTA en todo el sitio.
[ ] Cero banners apilados ni copys contradictorios ("sigue gratis" en cuentas trial).
[ ] Precios idénticos en las 4 fuentes (`pricing-catalog`, `ofertas-comerciales`, `niche/marketplace`, `/claver/precios`) con test verde.
[ ] Compra real de prueba con Mercado Pago (mensual o anual) activa el SKU sola y dispara `Purchase` server-side.
[ ] 4 rubros prioritarios con landing + demo + onboarding + paywall verificados.
[ ] `npx vitest run` completo en verde; commits pusheados a origin/main.
[ ] Informe final en docs/qa/AUDITORIA_VENDIBLE_<fecha>.md: qué se arregló, qué quedó pendiente, con links.

FORMA DE TRABAJO
- Antes de cada fase: lista de cambios propuesta (archivos) y riesgos. Después: diff resumido, tests
  ejecutados con su resultado real, SHA del commit.
- Si una decisión es de negocio (precio, rubro a ocultar, garantía), proponé 2 opciones con recomendación
  y esperá confirmación antes de publicarla.
```

---

## Notas para el dueño (no van en el prompt)

- **Qué detectó la auditoría en vivo y ya quedó inyectado en el prompt:**
  1. **92 rutas API faltantes del commit `72571ddf` ("calle"):** ~70 todavía se llaman desde pantallas reales (Agenda/Peluquería, Integraciones OAuth, Campos personalizados, Bancos cheques, Agro/IoT y casi toda la Torre Claver Cloud).
  2. **Crashes latentes por `Decimal.toFixed()`:** además de `/dashboard/pos/config` (ya corregido), el mismo patrón sigue vivo en Caja (`caja/page.tsx`), Ventas (`ventas/page.tsx`), cobro POS (`pos/page.tsx`), Simulador TES, Campus y Soporte.
  3. **Inconsistencia visual puntual en marketing y banners:** `claver-shell.tsx` oscurece el header al scrollear aunque la página sea clara, hay doble color de CTA primario (`emerald-600` vs `blue-600`), quedan 4 bloques con `bg-slate-950` (`landing-home-oficios-startup`, `agent-city`, `partners`, `ecommerce-cta-footer`), y el banner de especialista dice *"El resto del sistema sigue gratis"* incluso dentro de un trial pago de 14 días.
  4. **4 listas de precios que divergen hoy:** `pricing-catalog.ts` ($39.900 Core), `ofertas-comerciales.ts` ($12.900 Fiado / $29.900 Oficios / $89.000 Protheus), `niche-apps-catalog.ts` ($34.900 ONG REPROCANN) y copys sueltos ($35.000 puesta a punto / $135.000 / $350.000).
  5. **2 webhooks MP ya presentes:** `/api/webhooks/mercadopago` (billing Claver) y `/api/mercadopago/webhook` (POS de clientes) — el prompt ya aclara no mezclarlos e inyectar `Purchase` CAPI en el de billing.
- **Decisiones que siguen siendo tuyas antes de correrlo:** precios finales de cada escalón, confirmar los 4 rubros para ads y si ofrecés garantía de devolución.
- **Bugs ya corregidos en sesiones previas** (no hace falta repetirlos): i18n `cloudNav`, P2024 en superadmin, SW `no-response`, `/api/marketplace/catalog`, Premium resumen, `/api/agro/cannabis/*`, Club Cannábico → ONG REPROCANN, POS minimalista, topbar plegado, subida de certificados ARCA y `pos/config` `precioVenta.toFixed`.
