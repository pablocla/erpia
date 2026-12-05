# Estudio de Rubros, Escalabilidad y Foco Comercial Inmediato — Grupo Claver

**Fecha:** 4 de diciembre de 2026  
**Fuentes auditadas en el repositorio:** [`docs/GO_LIVE_PRD.md`](../GO_LIVE_PRD.md), [`COMERCIAL.md`](../../COMERCIAL.md), [`MEJORAS_POR_BOT.md`](../../MEJORAS_POR_BOT.md), [`docs/PRODUCTO_VENDIBLE_END_TO_END.md`](../PRODUCTO_VENDIBLE_END_TO_END.md), [`lib/comercial/go-live-packs.ts`](../../lib/comercial/go-live-packs.ts), [`lib/comercial/sub-saas-catalog.ts`](../../lib/comercial/sub-saas-catalog.ts), [`lib/niche/niche-apps-catalog.ts`](../../lib/niche/niche-apps-catalog.ts), [`lib/comercial/industry-templates.ts`](../../lib/comercial/industry-templates.ts), [`lib/onboarding/onboarding-ia.ts`](../../lib/onboarding/onboarding-ia.ts), [`prisma/schema.prisma`](../../prisma/schema.prisma).

---

## 1. Resumen Ejecutivo

El monolito de Claver tiene **cobertura técnica muy amplia**, pero **madurez comercial desigual** según el rubro:

- **Base técnica actual:** `327` modelos en Prisma (`194` referencias directas a `empresaId`), `559` rutas API, `205` páginas en `/dashboard/*` y `125` módulos de dominio en `lib/`.
- **Cobertura de rubros en catálogos:**
  - **8 packs autorizados Go-Live PRD (§3.1)** listos para vender con implementador.
  - **47 templates de industria** en `/demo/[industryId]`.
  - **22 Niche Apps** montadas sobre **5 motores reutilizables** (`movimientos`, `cuotas`, `agenda`, `consorcio`, `libreta`).
  - **31 apps Sub-SaaS** en el catálogo comercial (`21` disponibles, `7` en beta, `1` próximamente, `2` ocultas).
  - **23 perfiles en Onboarding IA** + verticales enterprise (**Inversiones Protheus**, **Clavergrow/Agro**, **Works: Energy / Infra / Blockchain**).
- **Decisión clave para salir a vender HOY:** No salir a vender 47 rubros a la vez. Concentrar el esfuerzo comercial y de pauta en **3 puntas de lanza PyME PRD** + **1 canal multiplicador B2B (Contadores/Partners)** + **1 oferta high-ticket acotada (Protheus Inversiones)**, frenando la venta cerrada de verticales bloqueados o en stub.

---

## 2. Mapa Completo de Rubros que Cubre el Sistema

### 2.1 Nivel 1 — Autorizados Go-Live PRD (§3.1, vendibles HOY con checklist §6)

Son los únicos packs con **promesa comercial autorizada** en [`lib/comercial/go-live-packs.ts`](../../lib/comercial/go-live-packs.ts) y [`docs/GO_LIVE_PRD.md`](../GO_LIVE_PRD.md):

| Pack / Rubro | SKU / Enganche | Golden Path | Qué se puede prometer | Qué NO prometer |
|---|---|---|---|---|
| **Libreta Fiado + Kiosco / Almacén** | `pos.fiado_barrio`, `pool-kiosco-barrio`, `pool-almacen-barrio`, `pool-almacen-rosario` | `/dashboard/fiado`, `/dashboard/pos`, `/dashboard/almacen` | Fiado digital gratis, caja diaria, stock, clientes, cobro parcial, 18 SKUs retail de barrio | Offline 100% infalible sin red; WhatsApp automático sin Twilio configurado |
| **POS + Factura Mostrador** | `pos.core`, `core.claver` | `/dashboard/pos`, `/dashboard/ventas` | Punto de venta táctil, tickets, factura A/B/C con CAE y contingencia CAEA | Alta AFIP mágica en 5 min sin certificado digital del cliente |
| **Ferretería Mostrador** | `pos.core` (`ferreteria`) | `/dashboard/ventas`, `/dashboard/pos` | Stock por código, venta rápida, cuenta corriente simple, presupuesto obra con validación tenant | Corte por m², obra civil compleja, multi-depósito avanzado (corralón en 28%) |
| **Cobranza WhatsApp** | `intang.cobranzas_wa` | `/dashboard/cuentas-cobrar` | Seguimiento de saldos y recordatorios (con Twilio o disparo `wa.me`) | Cobranza judicial ni bots autónomos sin configuración |
| **Monotributo / Freelance** | `pool-monotributo` (`freelance_mt`) | `/dashboard/ventas/presupuestos` | Presupuesto, cobro y factura C | Estudio contable integral |
| **Servicios Pro / Oficios Livianos** | `pool-servicios-pro` (`servicios_pro`) | `/dashboard/agenda`, `/dashboard/oficios` | Agenda + presupuestos en 3 niveles + link público `/p/trabajo/[token]` + seña Mercado Pago + CxC | OT Field con despacho complejo, contratos de mantenimiento preventivo |
| **Gimnasio / Membresías** | `niche.gimnasio_barrio` | `/dashboard/membresias` | Socios, planes, morosos, **cobro manual en caja** (`/api/membresias/[id]/cobrar`), renovación de vencimiento | Molinete / control de acceso físico, débito automático CBU, app propia del socio |
| **Club de Barrio** | `niche.club_barrio` | `/dashboard/nicho/club` | Socios, cuotas, cantina básica | Liga/federación o fixture profesional |

> **Add-ons transversales ya operativos (`COMERCIAL.md`):** **Claver AutoPool — Premium ERP 7** (Conciliador MP/Tarjetas, Recuperador Retenciones AFIP, Guardián de Caja POS, Reactivador B2B, Reponedor JIT, OCR Compras Proveedores, Ruteador de Entregas — $89.900/mes + IVA el pack) y **Pack Almacén Rosario** (18 SKUs POS por $34.900/mes + IVA).

---

### 2.2 Nivel 2 — Estado de los 9 Rubros Auditados (Evaluación Interna 3/12/2026)

Resumen consolidado de [`MEJORAS_POR_BOT.md`](../../MEJORAS_POR_BOT.md) actualizado con los últimos merges en `main`:

| Rubro | Madurez est. | Semáforo PRD | Estado real del código | Freno principal actual |
|---|---|---|---|---|
| **Servicios / Oficios** | ~70% | Vendible §3.1 (acotado) | P0 `updateTrabajo` y `createTrabajo` cerrados; loop presupuesto 3 niveles → seña MP → caja operativo | Falta correr 1 tenant real con seña MP en prod y limpiar copy de cuadrilla/fotos en `/f/servicios` |
| **Ferretería / Corralón** | Ferretería 62% / Corralón ~28% | Ferretería §3.1 / Corralón Bloqueado | P0 `crearPresupuestoObra` cerrado | Corralón necesita multi-depósito y preventa; falta cierre visual y tests propios |
| **Bar / Resto / KDS** | ~57% | Piloto §3.2 ($34.900 + IVA) | Mesas, comanda, KDS, cobro QR MP, `PATCH /api/hospitalidad/mesas` validado | Falta seed en prod y smoke de grabación; carta QR pedido/dividir cuenta no prometidos aún |
| **Gimnasio / Cuotas** | ~52% → ~60% post `ffedb80` | §3.1 / Piloto | **Recién cerrado**: cobro manual en caja real (`/cobrar`), aislamiento `empresaId` en `MembresiasService` | Falta pasada visual final y checklist §6 en 1 gym real |
| **Veterinaria y Consultorio** | ~47% | Piloto §3.2 | P0 `PATCH /api/historia-clinica/[id]` y whitelist `actualizarPaciente` cerrados | Sin nomenclador/Obras Sociales ni laboratorio/portal tutor; falta visual con datos reales |
| **Taller Mecánico** | ~38% | Piloto §3.2 (Simple v1) | P0 `OTService.crearOrden` cerrado; botón `OTFacturarButton` + `CuentaCobrar` agregados | Sale como Taller Simple (sin OT Field, WhatsApp `wa.me` manual); falta validar en prod |
| **Distribuidora / Logística** | Dist. 37% / Log. 23% | Dist. Piloto / Log. Bloqueado | Catálogo ya ocultó `logistics.fleet_enterprise` y `ops.gps` (marcados `planned`) | Falta unique compuesto por `empresaId` en 6 maestros (`DL-1`) |
| **Hotel / Reservas** | ~28% | Bloqueado | P0 de PIN entre empresas ya en `main`; hardening de `POST /api/hoteleria/llaves` | Cerraduras en modo mock (no vender como hardware real); falta smoke en prod |
| **IoT / Sensores / Agro** | IoT ~23% / Agro-Cerraduras 5% | Bloqueado | `ops.iot_kit` marcado `planned`; `POST /api/iot/lecturas` delega a `iotService` | `DispositivoIoT.codigo` aún `@unique` global; Agro/cerraduras no vendibles como kit hardware |

---

### 2.3 Nivel 3 — Long Tail de Rubros Cubiertos por Motores Compartidos (Piloto / Demo)

#### A. 23 Niche Apps sobre 5 Motores Genéricos (`lib/niche/niche-apps-catalog.ts`)
- **Motor `movimientos` (10 apps):** `taller` (Claver Taller), `fumigacion` (Claver Fumigación — piloto con mapa OSM), `obras` (Claver Obras), `acopio` (Claver Acopio), `remis` (Claver Remis), `plancha` (Claver Plancha / tintorería), `feria` (Claver Feria), `garantia` (Claver Garantía / inmobiliaria), `delivery` (Claver Delivery), `salon` (Claver Salón de eventos).
- **Motor `cuotas` (7 apps):** `gimnasio`, `club`, `club_canabico` (**Claver Club Cannábico / ONG REPROCANN** — panel conglomerado `/dashboard/club-canabico` con socios, legajo legal REPROCANN, cupos en gramos, dispensas, cultivo, insumos, compras, ventas y WhatsApp rápido por socio), `mutuo` (cooperativas), `escuela` (cuotas escolares), `colonia` (colonia de verano), `pena` (peñas/cultura).
- **Motor `agenda` (4 apps):** `consultorio`, `cancha` (reservas + seña), `peluqueria`, `veterinaria`.
- **Motor `consorcio` (1 app):** `consorcios` (liquidación de expensas).
- **Motor `libreta` (1 app):** `prestamista` (cuotas y cobranza).

#### B. 47 Industry Templates de Demo (`lib/comercial/industry-templates.ts`)
Cubre los rubros anteriores más verticales comerciales específicos para demo inmediata en `/demo/[industryId]`:
`almacen`, `kiosco`, `ferreteria`, `farmacia`, `veterinaria`, `clinica`, `gimnasio`, `salon_belleza`, `estacion_servicio`, `bar_restaurant`, `distribuidora`, `agro_acopio`, `agro_cannabis`, `carniceria`, `panaderia`, `supermercado`, `prestamista`, `freelance_mt`, `servicios_pro`, `fumigacion`, `contratista_obra`, `inmobiliaria`, `consorcios_admin`, `club_barrio`, `tintoreria`, `feria_puesto`, `obra_changas`, `acopio_grano`, `base_remis`, `consultorio_solo`, `inmo_garantia`, `cooperativa_cuotas`, `escuela_barrio`, `cancha_barrio`, `taller_mecanico`, `delivery_barrio`, `peluqueria_barrio`, `gimnasio_barrio`, `colonia_verano`, `salon_eventos`, `vet_barrio`, `pena_folklore`, `concesionaria`, `quimica`, `oficios`, `protheus`, `otro`.

#### C. Líneas Especiales y Corporativas
1. **Inversiones Protheus (`edge.investments` — `/claver/protheus`):** Micro-app + puente REST/AdvPL (`CLVINV01.PRW`, tabla `Z01/Z02/Z03`, `FINA100`) para tesorerías que operan TOTVS Protheus 12.1.2310.
2. **Claver Works (`/energy`, `/infra`, `/blockchain`):** Orquestación de leads → presupuesto → seña → partner para proyectos tercerizados (energía solar/EPC, obra civil/DC, auditoría Solidity).
3. **E-commerce B2C + Portal B2B + Integraciones:** Tienda online (`/tienda/[slug]`), portal mayorista por CUIT (`/portal`), MercadoLibre, TiendaNube, Shopify, WooCommerce.

### 2.4 Nivel 4 — Lo que NO se debe vender hoy (`GO_LIVE_NO_VENDER` y `SKUS_PLANNED_ONLY`)
- **Rubros bloqueados hasta motor OT Field:** `aire_acondicionado`, `electricista_field`, `piletero`, `jardineria`, y oficios complejos con inventario de equipos instalado o preventivo multi-técnico.
- **SKUs marcados `planned` / `oculto` (bloqueados en API y catálogo):** `ops.iot_kit`, `ops.gps`, `logistics.fleet_enterprise`, `mkt.reputacion_google`, `releva.formulario_web`, `franchise-hub`.

---

## 3. Análisis de Escalabilidad de la Plataforma

### 3.1 Fortalezas Arquitectónicas (Por qué SÍ escala)

1. **Multi-tenancy estricto a nivel DB y API:**
   - De `327` modelos Prisma, `194` tienen `empresaId Int`.
   - Guardia centralizado en [`lib/auth/empresa-guard.ts`](../../lib/auth/empresa-guard.ts) (`getAuthContext` + `whereEmpresa`), con enforcement automático de trial vencido y permisos por SKU (`reglaSkuParaRuta` + `canWriteAnySku`) en cada mutación (`POST/PUT/PATCH/DELETE`).
   - Esto permite correr **cientos o miles de PyMEs en la misma base PostgreSQL (Supabase)** con aislamiento lógico y activación modular sin deploy por cliente.

2. **Escalabilidad de Rubros sin Multiplicar Código (“Niche Factory”):**
   - En lugar de programar 22 módulos independientes desde cero, [`lib/niche/`](../../lib/niche/) abstrae **5 motores genéricos** (`movimientos-service`, `cuotas-service`, `consorcios-api-service`, `agenda`, `libreta`) que alimentan a 22 verticales vía configuración declarativa (`niche-apps-catalog.ts`) y la ruta dinámica `/dashboard/nicho/[appId]`.
   - **Impacto en escala:** lanzar un rubro nuevo de calle requiere definir su ficha, plantilla WhatsApp y seed, no construir tablas ni endpoints nuevos.

3. **Facturación AFIP / ARCA Multi-Tenant Real:**
   - A diferencia de sistemas que requieren servidor local por cliente, [`lib/afip/`](../../lib/afip/) almacena certificados `.crt` y `.key` por empresa en DB (vía `/api/afip/subir-certificados`), soporta WSAA, WSFE, WSFEX (exportación), WSFECred (FCE MiPyME), padrón A5, y **contingencia CAEA + cola offline** (`Service Worker` Serwist `/sw.js` + IndexedDB).

4. **Monetización Dual (Argentina + Internacional) y Canal Partners:**
   - [`lib/billing/`](../../lib/billing/) y [`lib/payments/`](../../lib/payments/) soportan **Mercado Pago** (suscripciones preapproval + webhooks + QR/links) y **Stripe** (`PAYMENTS_PROVIDER=auto` según `paisFiscal`), más billetera de comisiones multinivel para partners/contadores (**30% N1 / 5% N2**).

5. **Operación Serverless + Workers Desacoplados:**
   - Frontend y API en Next.js 15 App Router (Vercel) + Supabase Pooler (`DATABASE_URL`) / `DIRECT_URL`.
   - Tareas periódicas movidas fuera de los límites de cron de Vercel Hobby mediante GitHub Actions (`.github/workflows/cron-dispatcher.yml`), worker dedicado (`workers/automation-outbound-worker.ts`) y agente edge (`services/opo-edge-agent`).

### 3.2 Límites y Cuellos de Botella Actuales (Qué hay que resolver para escalar x10)

| Cuello de botella | Evidencia en repo | Impacto si crecemos rápido |
|---|---|---|
| **Vercel Hobby timeout (~10s)** | [`docs/deploy/VERCEL_ENV.md`](../deploy/VERCEL_ENV.md#L169-L176) | El generador de `/demo/[industryId]` (`maxDuration=60`) puede cortarse en plan Hobby; requiere Vercel Pro o demos pre-warmed. |
| **Brecha legal/administrativa SaaS** | [`docs/PRODUCTO_VENDIBLE_END_TO_END.md`](../PRODUCTO_VENDIBLE_END_TO_END.md#L62-L86) | Falta automatizar la factura A/B de Claver al suscriptor, SLA publicado, SOW firmable de implementación y política de bajas/retención. |
| **4 tests heredados en rojo en CI** | `npm test` (3 archivos `legacy-bridge` y `protheus-invest`) | Ruido en CI de `main` que impide usar `verify` como gate estricto de merge. |
| **Aislamiento pendiente en 2 verticales no-PRD** | `MEJORAS_POR_BOT.md` | `DispositivoIoT.codigo` global (IoT) y 6 maestros de Distribuidora (`DL-1`) todavía requieren unique compuesto con `empresaId`. |
| **Deuda de build flags** | [`next.config.ts`](../../next.config.ts#L60-L67) | `ignoreBuildErrors: true` e `ignoreDuringBuilds: true` ocultan errores de tipos/lint hasta que explotan en runtime o refactor. |

---

## 4. Dónde Hacer Más Hincapié para Salir a Vender AHORA

Regla comercial: **foco brutal en lo que ya cierra en < 48 hs y tiene riesgo técnico cercano a cero.**

### Prioridad 1 — Punta de lanza masiva (CAC bajo): Kioscos y Almacenes de Barrio
- **Oferta de entrada:** **Libreta de Fiados Gratis (`/f`)** — `$0`, sin tarjeta, 1 dueño + 1 cajero.
- **Ruta de monetización (upsell natural día 7–15):**
  1. Disparo de cobranza WhatsApp / link de pago (`Cobrá` — $20.000/mes + IVA) o **Pack Almacén Rosario** ($34.900/mes + IVA con 18 herramientas de mostrador: envases, vales, importador de listas de distribuidora, 2×1, arqueo ciego).
  2. Facturación AFIP + Core ($29.900–$39.900/mes + IVA).
- **Por qué empujarlo ahora:** Fricción cero para el dueño de barrio, 100% alineado con §3.1, setup en < 0.5 días.

### Prioridad 2 — Mejor relación Ticket / Madurez técnica: Oficios Livianos y Ferreterías de Mostrador
- **A) Servicios / Oficios livianos (`pool-servicios-pro`, ~70% madurez):**
  - **Pitch ganador:** *"Dejá de mandar presupuestos por audio de WhatsApp y de poner materiales de tu bolsillo. Mandá 3 opciones en link y cobrá la seña por Mercado Pago."*
  - **Por qué ahora:** Los P0 de aislamiento tenant ya se cerraron y el loop presupuesto → `/p/trabajo/[token]` → seña MP → caja funciona. Foco inmediato: cerrar los primeros **5 tenants reales** (plomeros/electricistas/gasistas) sin prometer cuadrillas ni planos complejos.
- **B) Ferretería de mostrador (`pos.core`, 62% madurez):**
  - **Pitch ganador:** *"Mostrador rápido + actualización de listas + cuenta corriente de clientes sin Excel."* (Evitar prometer corralón multi-depósito por ahora).

### Prioridad 3 — Recurrencia predecible (Cuotas): Gimnasios, Clubes de Barrio y Consorcios
- **Gimnasio (`niche.gimnasio_barrio`) y Club de Barrio (`niche.club_barrio`):**
  - Con el cobro manual en caja (`/api/membresias/[id]/cobrar`) ya integrado y aislado por empresa en `main`, el flujo **alta socio → plan → cobro en caja → aviso WhatsApp a morosos** está listo para salir a vender a gimnasios de barrio, estudios de pilates y clubes (aclarando que no incluye molinete ni débito CBU).
- **Consorcios (`niche.consorcios`) y Prestamistas (`niche.prestamo_barrio`):**
  - Marcados en código como `CABALLOS_CALLE_APP_IDS` para venta directa en calle con ticket accesible ($10.000–$29.900/mes + IVA).

### Prioridad 4 — Canal Multiplicador B2B + High-Ticket
- **Contadores y Estudios / Partners (`/claver/partners`):** Cada estudio contable trae 5–20 PyMEs ya precalificadas y resuelve el cuello de botella de los certificados AFIP/ARCA. La comisión (30% N1 / 5% N2) y la billetera ya existen.
- **Inversiones Protheus (`edge.investments` — $89.000+/mes + IVA):** Venta consultiva directa a partners TOTVS / empresas medianas que ya usan Protheus 12.1.2310; es un mercado distinto que no compite con el soporte de calle.

### Qué frenar hoy (No gastar pauta ni horas de venta)
1. **No pautar ni cerrar contratos** de: Agro/IoT (`ops.iot_kit`), Flotas/Logística (`logistics.fleet_enterprise`, `ops.gps`), Clínicas con Obras Sociales (`health` al 60%), Hotel con cerraduras físicas, ni Oficios Field pesados (aire acondicionado/fumigación compleja con inventario de equipos).
2. **En Bar/Resto (`$34.900 + IVA`) y Taller Simple:** vender únicamente como **piloto controlado** (ej. primeras 5 cuentas presenciales con alcance escrito) hasta completar smoke en producción con seed real.
