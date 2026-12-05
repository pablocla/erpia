# Revisión Visual y Plan de Centralización de Landings — Grupo Claver

**Fecha:** 4 de diciembre de 2026  
**Referencias de diseño:** [`PRODUCT.md`](../../PRODUCT.md), [`DESIGN.md`](../../DESIGN.md), [`app/globals.css`](../../app/globals.css)

---

## 1. Diagnóstico: Por qué hoy se siente fragmentado

El repositorio acumuló **más de 20 landings públicas** repartidas en **6 shells/headers distintos**, con cambios bruscos de estética (modo claro crema vs oscuro `slate-950`), nombres de marca superpuestos y enlaces cruzados desactualizados cuando se movió la home.

### 1.1 Mapa de landings activas y shells detectados

| Ruta | Componente | Shell / Chrome | Estética base | Tipografía display | Rol actual |
|---|---|---|---|---|---|
| `/` | [`HoldingHome`](../../components/works/holding-home.tsx) | Header propio inline | Dark `bg-slate-950` + gradientes `violet`/`fuchsia`/`amber`/`emerald` | Sans (sin Fraunces) | Selector Holding (`Soft · Energy · Infra · Blockchain`) |
| `/software` | [`LandingHomePuertas`](../../components/marketing/landing-home-puertas.tsx) | Header propio sticky | Dark `bg-slate-950` + CTA `emerald-500` | Fraunces | Entrada PyME Tier A (Ferretería, Oficios, Gym) |
| `/f` | [`LandingFPage`](../../app/f/page.tsx) | [`LandingFChrome`](../../components/marketing/landing-f-chrome.tsx) | **Light OKLCH** (`--background`, `--landing-cta`, `--landing-badge-free`) | Fraunces | Tobogán Libreta Fiado Gratis (`$0`) |
| `/f/servicios` | [`LandingFServiciosPage`](../../app/f/servicios/page.tsx) | `LandingFChrome` | **Light OKLCH** | Fraunces | Tobogán Oficios (Presupuestos 3 niveles + seña) |
| `/erp` | [`ErpFacebookLanding`](../../components/marketing/erp-facebook-landing.tsx) | `LandingFChrome` | **Light OKLCH** | Fraunces | Landing pauta Facebook → demo `kiosco` |
| `/claver/claverp` (+5 subrutas) | [`ClavERPProductHub`](../../components/marketing/claverp-product-hub.tsx) | [`ClaverShell`](../../components/marketing/claver-shell.tsx) | Dark-hero `slate-950` + secciones claras | Fraunces | Hub completo ClavERP (precios, módulos, conexiones, ecommerce) |
| `/claver/apps` (+`[slug]`) | [`ClaverAppsMarketplace`](../../components/marketing/claver-apps-marketplace.tsx) | `ClaverShell` | Dark `slate-950` + cards | Fraunces | Catálogo AutoPool + 31 Sub-SaaS + Almacén Rosario |
| `/claver/almacen-rosario` | `AlmacenRosarioVitrine` | `ClaverShell` (`light`) | Light con gradiente `orange-50/80` | Fraunces | Vitrina Pack Almacén Rosario (18 SKUs) |
| `/claver/clavergrow` | [`ClavergrowProductHub`](../../components/marketing/clavergrow-product-hub.tsx) | `ClaverShell` | Dark `emerald-950 → slate-950` | Fraunces | Hub Agro / Clavergrow |
| `/claver/partners` | Page inline | `ClaverShell` | Light/Dark mixto | Fraunces | Programa de Partners (30% N1 / 5% N2) |
| `/claver/protheus` | `ProtheusPartnerLanding` | Propio | Propio | Propio | Micro-app Protheus Inversiones (`edge.investments`) |
| `/explorar` (`noindex`) | [`ClaverMatrixHub`](../../components/marketing/claver-matrix-hub.tsx) | `ClaverShell` | Mixto | Fraunces | Hub viejo interactivo por `?dolor=` |
| `/arca` | Page inline | Header propio inline | Dark `bg-slate-950` + `amber-500` | Fraunces | Landing suelta Facturación ARCA/AFIP |
| `/peluqueria` | Page inline | Sin shell compartido | Dark `bg-slate-950` + `amber`/`purple` blur | Sans (sin Fraunces) | Landing suelta Peluquerías/Barberías |
| `/por-que-claver` | Page inline (`"use client"`) | Header propio inline | Dark `bg-slate-950` | Sans/Mixto | Manifiesto + simulador de presupuestos por audio |
| `/energy`, `/infra`, `/blockchain` | [`SegmentLanding`](../../components/works/segment-landing.tsx) | Header propio sticky | Dark `bg-slate-950` + `amber-400` | Sans | Landings Works (tercerización/EPC/audit) |
| `/agent-city`, `/campus`, `/clavernet` | Páginas sueltas | Propios | Varios | Varios | Experimentos / ecosistema / docs |
| **Redirects legacy:** `/claver`, `/marketing`, `/fiado`, `/oficios`, `/ecommerce`, `/modulos` | `redirect()` | — | — | — | Redirigen a `/`, `/f`, `/f/servicios`, `/claver/ecommerce`, `/claver/claverp/modulos` |

---

## 2. Hallazgos Concretos de la Revisión Visual y UX

### 2.1 Inconsistencia visual entre páginas (salto abrupto de identidad)
1. **Choque Light vs Dark:** Un usuario que entra por `/software` (`bg-slate-950` oscuro con botón verde `emerald-500`) y hace clic en un flujo de `/f` o `/erp` (`LandingFChrome`, fondo claro `--background` con botón naranja/ámbar `--landing-cta`) siente que **cambió de empresa**.
2. **Violaciones directas a [`PRODUCT.md`](../../PRODUCT.md) y [`DESIGN.md`](../../DESIGN.md):**
   - [`app/globals.css`](../../app/globals.css#L1200-L1205) ya define los tokens oficiales para landings (`--landing-cta`, `--landing-cta-hover`, `--landing-cta-fg`, `--landing-badge-free`, `--landing-accent`), pero **solo `LandingFChrome` los usa**. El resto hardcodea `bg-slate-950`, `emerald-500`, `amber-500`, `orange-50`.
   - [`HoldingHome`](../../components/works/holding-home.tsx#L13) usa `from-violet-500/20 to-fuchsia-500/5` y [`app/peluqueria/page.tsx`](../../app/peluqueria/page.tsx#L16) usa `from-amber-500/15 via-purple-500/5` — gradientes violeta/púrpura explícitamente prohibidos en `PRODUCT.md` ("Anti-references: Gradientes purple-to-blue / clichés AI") y ambos omiten `Fraunces`.
3. **Seis barras de navegación distintas:** `HoldingHome`, `LandingHomePuertas`, `LandingFChrome`, `ClaverShell`, `SegmentLanding`, y headers ad-hoc en `/arca` y `/por-que-claver`. Cambian altura, links, logos (`group-full`, `claverp-full`, `clavergrow-full`), botones ("Soft trial", "Empezar gratis", "Ingresar", "Ya tengo cuenta") y comportamiento móvil.

### 2.2 Fugas de navegación, copy desactualizado y confusión de marca
1. **Enlaces rotos por migración de rutas:**
   - En [`app/arca/page.tsx`](../../app/arca/page.tsx#L32), el botón dice `"Volver a Oficios"` y apunta a `href="/"` — pero `/` ahora es el **Holding** (`Soft · Energy · Infra · Blockchain`), no Oficios.
   - En [`ClavergrowProductHub`](../../components/marketing/clavergrow-product-hub.tsx#L33), el breadcrumb apunta a `/claver`, que hoy hace `redirect("/")` al Holding.
   - `/marketing` redirige a `/claver`, que a su vez redirige a `/` (doble salto sin explicar qué es Soft).
2. **Copy no alineado con `GO_LIVE_PRD.md` y la última limpieza de catálogo:**
   - [`app/por-que-claver/page.tsx`](../../app/por-que-claver/page.tsx#L35-L40) sigue centrado en presupuestos generados desde **audio/voz** (`Mic`, `audioExamples`), mientras que en `LandingHomeOficiosStartup` ya se corrigió a carga manual en 3 niveles sin transcripción de audio.
   - [`app/f/servicios/page.tsx`](../../app/f/servicios/page.tsx#L131-L148) menciona *"Fotos del antes/después"* y *"Cuadrilla: El viernes hay 2 jornales sin cerrar"*, que `GO_LIVE_PRD.md` §3.1 excluye de la promesa base de `servicios_pro`.
3. **Proliferación de sub-marcas en el primer contacto:** El visitante ve en pocas pantallas `Grupo Claver`, `Claver Soft`, `ClavERP`, `Claverp`, `Claver AutoPool`, `Claver Works`, `Clavergrow`, `ClaverNet`, `Claver Cloud`. Para una PyME argentina, esto diluye la propuesta de valor en los primeros 5 segundos.

### 2.3 Fricción de conversión
- Demasiadas puertas compitiendo entre sí: `/`, `/software`, `/erp`, `/f`, `/f/servicios`, `/claver/claverp`, `/claver/apps`, `/explorar`, `/peluqueria`, `/arca`, `/por-que-claver`.
- En `/` (root de `claver.com.ar`), el 75% de la pantalla (3 de 4 tarjetas: Energy, Infra, Blockchain) corresponde a servicios terciarizados Works, desplazando a `/software` al producto SaaS principal que sí está listo para vender masivamente.

---

## 3. Arquitectura Objetivo: Cómo Centralizar Todo

La meta es pasar de **20+ landings inconexas y 6 headers** a **1 solo Design System de marca + 1 arquitectura de 4 superficies públicas claras**, preservando con `redirect` / aliases las URLs de campañas activas (`/f`, `/f/servicios`, `/erp`) para no romper Ads ni links ya impresos en QR.

### 3.1 Unificación Visual (1 solo Chrome + Tokens OKLCH)

Crear un **único shell de marca** (ej. consolidar `ClaverShell` + `LandingFChrome` en un componente parametrizable por `variant: "editorial" | "conversion" | "works"`):

1. **Estética unificada ("Editorial Operativo Argentino"):**
   - **Base clara por defecto** (`--background: oklch(0.975 0.004 245)`, `--card: oklch(0.995 0 0)`) siguiendo `DESIGN.md` — transmite seriedad fiscal argentina (ARCA/AFIP, pesos, factura) y coincide con los tokens `--landing-*` de `globals.css`.
   - **Dark mode / acento oscuro opcional** solo para bloques de contraste o verticales Enterprise/Works (`bg-[var(--foreground)]` o tokens `.dark` de `globals.css`, **nunca** `bg-slate-950` ni gradientes `violet`/`purple` hardcodeados).
   - **Tipografía estricta:** `Fraunces` (`font-display`) en H1/H2 de marca + `Manrope` (`font-sans`) en cuerpo, botones y tarjetas.
   - **CTA único y reconocible:** Usar `--landing-cta` / `--primary` de forma consistente en todas las landings, con micro-copy estándar: *"Empezar gratis · Sin tarjeta"*.
2. **Dos modos de header dentro del mismo componente:**
   - **`mode="full"`** (Home, `/software`, `/soluciones`, `/apps`, `/partners`): Logo `Claver` + 4 links máximos (`Soluciones`, `Apps y Precios`, `Demo`, `Partners`) + `Ingresar` + `Empezar gratis`.
   - **`mode="focus"`** (toboganes de Ads `/f`, `/f/servicios`, `/erp`): Solo Logo + `Ya tengo cuenta` (sin distracciones ni mega-menús, manteniendo la tasa de conversión actual).

### 3.2 Mapa de Centralización de Rutas (De 25+ rutas a 4 ejes)

| Eje Canónico | Ruta Propuesta | Qué unifica | Qué pasa con las rutas viejas |
|---|---|---|---|
| **1. Home Principal (Entrada PyME)** | `/` (o `/software` como mirror limpio si `/` queda Holding) | Propuesta única de Claver para PyMEs argentinas con **3 puertas PRD**: **Kiosco/Fiado**, **Mostrador/Ferretería**, **Oficios/Gym**, + acceso discreto en footer/topbar a `Works` y `Protheus` | `/claver`, `/marketing`, `/explorar`, `/por-que-claver` → `redirect` o integrados como secciones (manifiesto + FAQ) |
| **2. Landings Verticales Data-Driven** | `/soluciones/[slug]` (motor único `SolutionLanding` parametrizado desde catálogo) | Reemplaza páginas sueltas escritas a mano (`/arca`, `/peluqueria`, `/claver/almacen-rosario`, `/claver/clavergrow`, `/claver/claverp/[slug]`, `/claver/apps/[slug]`) con **1 solo template** alimentado por datos + badge automático de estado (`PRD` / `Piloto` / `Próximamente`) conectado a `go-live-packs.ts` | `/arca`, `/peluqueria` → `redirect` a `/soluciones/arca` y `/soluciones/peluqueria` (o renderizan el template unificado manteniendo URL) |
| **3. Toboganes de Pauta (Ads)** | `/f`, `/f/servicios`, `/erp` | Mantienen sus URLs exactas (por QRs, Meta Pixel y campañas), pero pasan a usar el **mismo kit visual** (`LandingWrap` + secciones reutilizables `HeroPreview`, `TrustStrip`, `FaqSection`, `CtaBlock`) y copy 100% validado contra `GO_LIVE_PRD.md` | `/fiado` → `/f`, `/oficios` → `/f/servicios` (ya implementado) |
| **4. Catálogo, Partners y Enterprise** | `/apps` (alias `/claver/apps`), `/partners` (alias `/claver/partners`), `/works/[segment]` (`/energy`, `/infra`, `/blockchain`), `/protheus` | Unifica `/claver/claverp/*` + `/claver/apps` en **un solo catálogo/pricing oficial (+ IVA)** y separa claramente **Works** y **Protheus** del embudo PyME | `/modulos`, `/claver/claverp/precios`, `/claver/claverp/modulos` → consolidar en tabs/anclas de `/apps` y `/soluciones/erp` |

---

## 4. Plan de Ejecución Recomendado (3 Fases)

1. **Fase 1 — Higiene inmediata (1–2 días, cero riesgo de tráfico):**
   - Corregir enlaces rotos (`/arca` `"Volver a Oficios"` → `/f/servicios`, `Clavergrow` `/claver` → `/`).
   - Alinear copy de `/f/servicios` y `/por-que-claver` con `GO_LIVE_PRD.md` (sin promesa de transcripción de audio ni cuadrillas en el pack starter) o redirigir `/por-que-claver` → `/f/servicios`.
   - Definir claramente en `/` si la puerta principal de `claver.com.ar` es **Claver Software (PyMEs)** (recomendado para salir a vender ya) dejando `Works (Energy/Infra/Blockchain)` en `/works` o en una barra secundaria del Holding.

2. **Fase 2 — Unificación de Sistema Visual (3–4 días):**
   - Extraer `BrandChrome` (con `mode="full" | "focus"`) y secciones compartidas (`LandingHero`, `PreviewCard`, `ProofGrid`, `PricingIvaCard`, `LandingFaq`) usando exclusivamente tokens OKLCH de `app/globals.css`, `Fraunces` + `Manrope`, eliminando `bg-slate-950` y gradientes violeta/púrpura sueltos.
   - Migrar primero `/`, `/software`, `/f`, `/f/servicios`, `/erp` y `/claver/apps`.

3. **Fase 3 — Consolidación de Rutas Verticales (3–5 días):**
   - Migrar `/arca`, `/peluqueria`, `/claver/almacen-rosario`, `/claver/clavergrow`, `/claver/claverp/*` al template único `/soluciones/[slug]` alimentado por `go-live-packs.ts` + `sub-saas-catalog.ts`, manteniendo `301` redirects desde las rutas históricas.
   - Resultado: **de 25+ páginas mantenidas a mano a 1 sistema visual coherente**, con precios `+ IVA` y promesas sincronizadas desde una sola fuente de verdad.
