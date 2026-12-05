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
  lib/comercial/precio-minimo.ts, lib/comercial/product-shell.ts, lib/comercial/paywall-disparo.ts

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
FASE 0 — Inventario (no editar todavía, 1 entregable)
══════════════════════════════════════════════════════════════════════
Generá docs/qa/AUDITORIA_VENDIBLE_<fecha>.md con una tabla por superficie
(Marketing público / Signup-Demo / Dashboard lite por rubro / POS / Claver Cloud):
| Ruta | Problema | Severidad P0-P2 | Evidencia (archivo:línea o status HTTP) | Fix propuesto |

Chequeos mínimos:
a) Rutas API borradas por el commit 72571ddf ("calle") que todavía se llaman desde el front:
   `git show --stat 72571ddf` → cruzar cada ruta borrada con `git grep "/api/<ruta>"` en app/ y components/.
   Ya restauradas: /api/marketplace/catalog, /api/marketplace/intangibles/premium/resumen, /api/agro/cannabis/*.
   Faltan revisar: /api/marketplace/checkout, /api/marketplace/jobs/[id], /api/marketplace/provision,
   /api/marketplace/intangibles/cobranzas/resumen, ocr-compras, reponedor/pedido-auto y cualquier otra.
b) `node scripts/audit-api-guards.mjs`: listar las 135 rutas sin guard y clasificar
   (pública legítima: webhooks, health, analytics, landing forms / debe tener guard). P0 primero:
   config/maestros, config/numeradores, config/plan-cuentas, config/plantillas-asiento,
   config/tablas-auxiliares, afip/emitir-factura, afip/padron, afip/test-conexion, afip/setup-homologacion.
c) Patrón Decimal: `git grep -n "\.toFixed(" app components` donde el valor venga de Prisma
   (precioVenta, monto, total, saldo). Envolver en Number(x ?? 0).
d) i18n: toda key usada en navs exista en los 5 messages/*.json (hay test en
   __tests__/integrations/connection-service.test.ts; extender a dashboard nav y marketing).
e) N+1 / pool Prisma (P2024): buscar loops con `await prisma.` dentro de `for`/`map` en lib/ops, lib/reportes,
   lib/integrations; batch con groupBy / findMany + Map.
f) Service Worker: confirmar que app/sw.ts solo cachea `/dashboard/pos` exacto y hace bypass del resto.

══════════════════════════════════════════════════════════════════════
FASE 1 — Corrección P0 (lo que un cliente vería romperse en la demo)
══════════════════════════════════════════════════════════════════════
- Restaurar o eliminar cada llamada a API inexistente detectada en 0.a (si el feature no se vende, borrar la UI).
- Agregar guard a las rutas P0 de 0.b.
- Corregir todos los .toFixed sobre Decimal de 0.c.
- Ningún 404/500 ni error rojo en consola en este recorrido (verificar con curl/node fetch o navegador):
  / → /claver/precios → /demo/<rubro> → /login/register?trial=14 → /dashboard → /dashboard/pos →
  cobrar venta ticket → /dashboard/pos/cierre → /dashboard/apps → /dashboard/mi-plan → checkout MP.
- Tests: `npx vitest run` de los módulos tocados + test de regresión por bug.

══════════════════════════════════════════════════════════════════════
FASE 2 — Minimalismo (menos es más vendible)
══════════════════════════════════════════════════════════════════════
Principio: cada pantalla tiene UNA acción primaria visible, el resto plegado en menús con
título + 1 línea explicativa (patrón ya aplicado en topbar "Herramientas" y POS "Caja ▾ / Ajustes ▾").

Marketing público (components/marketing/*, app/claver/*):
- Navbar pública: máximo 5 ítems + 1 CTA. Hoy hay ~10 (Apps combate, ERP, Demos interactivos, Agent City,
  Protheus, Partners, Precios, Contacto, Claver Cloud). Propuesta:
  [Rubros ▾] [Precios] [Demos] [Contacto] ……… [Iniciar sesión] [Probar 14 días →]
  Protheus, Partners, Agent City, Claver Cloud → footer o dentro de "Rubros ▾ / Empresas".
- Un solo color de CTA primario en todo el sitio (var(--primary)); el verde queda para estados "OK".
- Home: hero con 1 frase de dolor + 1 CTA + selector de rubro (chips). Fuera carruseles, contadores falsos,
  testimonios inventados.
- Cada landing de rubro: Hero → 3 dolores → 3 pantallas reales → precio → FAQ (5) → CTA. Nada más.

Dashboard:
- Sidebar lite por rubro: ≤ 7 ítems (ya existe SidebarLiteNav). Revisar cada shell de product-shell.ts.
- Home del dashboard: 4 KPIs + 1 acción principal ("Abrir POS" / "Cargar cliente" según rubro) +
  checklist de 3 pasos. Eliminar banners apilados: como máximo 1 banner a la vez
  (prioridad: impersonación > offline > trial por vencer > upsell).
- Configuración (/dashboard/configuracion): convertir en asistente por pasos
  (Datos fiscales → Certificado ARCA → Punto de venta → Medios de cobro → Listo) con estado ✓ por paso
  y textos "para qué sirve" en lenguaje de comerciante, no de contador.
- Formularios: labels arriba, placeholders de ejemplo argentino, validación inline, botón primario abajo a la derecha.

══════════════════════════════════════════════════════════════════════
FASE 3 — Monetización (que cada clic lleve a cobrar)
══════════════════════════════════════════════════════════════════════
3.1 Escalera de precios única (fuente de verdad en código, no en copys sueltos):
    - GRATIS "Ancla" por rubro (ej. Libreta Fiado / Agenda) → engancha, sin tarjeta.
    - PLAN RUBRO (ej. Claver POS, Claver Fiado, app nicho) → mensual ARS + IVA, trial 14 días.
    - PLAN NEGOCIO (POS + Factura ARCA + Stock + Clientes) → el plan "recomendado".
    - ADD-ONS por SKU (WhatsApp cobro, Factura ARCA, Envases, Premium 7, empleados digitales).
    - SERVICIO 1 a 1 (puesta a punto, migración, implementación ARCA) → pago único.
    Validar que precio-minimo.ts, marketplace-catalog.ts, niche-apps-catalog.ts y /claver/precios
    muestren los MISMOS números. Agregar test de coherencia (ya existe catalog-coherence.test.ts: extenderlo).

3.2 Paywalls contextuales (lib/comercial/paywall-disparo.ts):
    - Disparar en el momento de valor, no al entrar: al intentar facturar con CAE, al mandar el 3er WhatsApp,
      al superar N productos / N clientes, al querer el cierre Z en PDF.
    - Modal: qué ganás (1 línea) · precio + IVA · botón "Activar con Mercado Pago" · "Ahora no".

3.3 Checkout:
    - Un solo flujo Mercado Pago (suscripción preapproval) para planes y add-ons; activación automática
      del SKU por webhook; pantalla de retorno con estado claro (aprobado / pendiente / rechazado).
    - Trial: aviso día 10, 13 y 14 (banner + email + WhatsApp); al vencer, modo solo lectura, nunca perder datos.
    - Facturar la suscripción con Factura C/B desde la propia empresa Claver (dogfooding ARCA).

3.4 Medición (sin esto no se puede escalar ads):
    - Eventos: ViewContent (landing rubro), Lead (form/WA), StartTrial (registro), Activation
      (1ra venta / 1er cliente / 1ra factura), Purchase (webhook MP aprobado, con value en ARS).
    - Meta Pixel + Conversions API server-side para Purchase; UTMs y `ref` persistidos desde /demo hasta Empresa.
    - Tablero simple en Claver Cloud: visitas → trials → activados → pagos, por rubro y por campaña.

3.5 Ofertas para salir a vender (calle + ads):
    - Link corto por rubro con demo precargada (`/demo/<rubro>?ref=<vendedor>`), comisión partner trazable.
    - Pack "Puesta en marcha" pago único (hoy figura $35.000 en banner: unificar precio y copy).
    - Garantía: "Si en 14 días no cobraste más rápido, no pagás".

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
[ ] audit-api-guards sin P0; ninguna ruta de datos de tenant sin guard.
[ ] Navbar pública ≤ 5 ítems + 1 CTA; un solo color de CTA en todo el sitio.
[ ] Precios idénticos en código, /claver/precios, paywalls y checkout (test verde).
[ ] Compra real de prueba con Mercado Pago activa el SKU sola y queda registrada como Purchase.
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

- **Decisiones que solo vos podés tomar antes de correrlo:** precios finales de cada escalón, los 4 rubros para ads, y si ofrecés garantía de devolución.
- **Bugs ya corregidos en esta sesión** (el agente no debería rehacerlos): i18n `cloudNav`, P2024 en superadmin, SW `no-response`, `/api/marketplace/catalog`, Premium resumen, `/api/agro/cannabis/*`, Club Cannábico → ONG REPROCANN, POS minimalista, topbar plegado, subida de certificados ARCA y `precioVenta.toFixed`.
