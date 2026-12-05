# Arquitectura Multi-Tenant, Emisión de Reportes y Hoja de Ruta para la Prosperidad Digital — Grupo Claver

**Fecha:** 4 de diciembre de 2026  
**Propósito:** Documentación técnica de referencia para ingeniería, producto y arquitectura, más diagnóstico estratégico sobre dónde hacer hincapié para que Claver pase de ser un sistema de registro a un **espacio real donde las empresas argentinas prosperen digitalmente**.

**Documentos relacionados:**
- [`docs/GO_LIVE_PRD.md`](../GO_LIVE_PRD.md) — Packs autorizados a producción vs. piloto
- [`docs/PRODUCTO_VENDIBLE_END_TO_END.md`](../PRODUCTO_VENDIBLE_END_TO_END.md) — Cadena completa comercial → soporte
- [`docs/comercial/ESTUDIO_RUBROS_ESCALABILIDAD_Y_VENTA.md`](../comercial/ESTUDIO_RUBROS_ESCALABILIDAD_Y_VENTA.md) — Rubros y escalabilidad
- [`docs/comercial/INGRESO_LINEAL_Y_MODO_VISITA.md`](../comercial/INGRESO_LINEAL_Y_MODO_VISITA.md) — Ingreso lineal y Modo Visita en tablet

---

## 1. Arquitectura Multi-Tenant: Roles, Jerarquía y Aislamiento

El sistema opera bajo un modelo **single-database, shared-schema multi-tenant** sobre PostgreSQL (Supabase + Prisma ORM), con **`327` modelos** totales y **`194` referencias directas `empresaId Int`**.

### 1.1 Diagrama de Jerarquía de Acceso

```mermaid
flowchart TD
    OWN["Admin General / Owner Claver<br/>(CLAVER_OWNER_EMAIL · CLAVER_ANALYST_GLOBAL=1)"] -->|"Acceso global sin restricción"| CLOUD["Claver Cloud (/claver-cloud/*)"]
    AN["Analista Claver<br/>(CLAVER_ANALYST_EMAILS o rol analista_claver)"] -->|"Scope vía prisma.analistaAsignacion<br/>mode: all | assigned | none"| CLOUD

    CLOUD -->|"Impersonación JWT HS256 (TTL 2h)<br/>impersonating: true + previewKind"| TA["Tenant A (empresaId = 1)"]
    CLOUD -->|"Impersonación auditada"| TB["Tenant B (empresaId = 2)"]

    subgraph TenantA["Tenant A (aislado por empresaId)"]
        ADM["Admin del Tenant<br/>dueno | administrador | admin | propietario"]
        GER["Gerente<br/>(operación sin gestionar usuarios)"]
        OP["Usuarios Operativos<br/>cajero | vendedor | mozo | deposito | contador<br/>profesional | vendedor_ruta | personal_servicio | stakeholder"]
        ADM -->|"canManageUsers()"| GER
        ADM -->|"Alta / invitación email o Google"| OP
    end

    TA --> TenantA
```

### 1.2 Responsabilidades y Controles en Código

| Capa | Identificación | Alcance | Implementación |
|---|---|---|---|
| **Admin General / Owner** | `CLAVER_OWNER_EMAIL` o `CLAVER_ANALYST_GLOBAL=1` | Acceso total a Claver Cloud, todos los tenants, billing, partners, provisioning y salud de plataforma | [`lib/auth/claver-analyst.ts`](../../lib/auth/claver-analyst.ts) |
| **Analista Claver** | `CLAVER_ANALYST_EMAILS` o rol `analista_claver` | Solo los tenants donde tenga `prisma.analistaAsignacion` activa (`mode: "assigned"`). Nunca mezcla datos sin impersonación explícita | [`lib/auth/claver-analyst.ts`](../../lib/auth/claver-analyst.ts), [`lib/auth/impersonation.ts`](../../lib/auth/impersonation.ts) |
| **Impersonación Cloud → ERP** | Token JWT HS256 (`expiresIn = "2h"`) con `impersonating: true`, `impersonatedBy`, `analystEmail` y `previewKind: "tenant" \| "rol" \| "rubro"` | Permite operar/diagnosticar dentro de un tenant o previsualizar un rol (`cajero`, `mozo`) dejando rastro de quién impersonó | [`lib/auth/impersonation.ts`](../../lib/auth/impersonation.ts), [`lib/auth/preview-experience.ts`](../../lib/auth/preview-experience.ts) |
| **Admin del Tenant** | `dueno`, `administrador`, `admin`, `propietario` | Gestión completa de su `empresaId`: usuarios (`canManageUsers`), certificados AFIP, cajas, precios, módulos y configuración | [`lib/auth/admin-roles.ts`](../../lib/auth/admin-roles.ts) |
| **Usuarios Operativos** | `cajero`, `vendedor`, `mozo`, `deposito`, `contador`, `profesional`, `vendedor_ruta`, `personal_servicio`, `stakeholder` | Acceso restringido a su pantalla operativa por rol (`getHomePathForRol`), sin acceso a costos, configuración ni otras empresas | [`lib/auth/home-redirect.ts`](../../lib/auth/home-redirect.ts), [`lib/auth/roles.ts`](../../lib/auth/roles.ts) |

---

## 2. Aislamiento REST y SOAP por Tenant

```mermaid
flowchart LR
    REQ["Request HTTP"] --> MW["middleware.ts<br/>Validación JWT (jose) + rutas públicas"]
    MW --> GUARD["getAuthContext()<br/>extrae empresaId desde el JWT"]
    GUARD --> ENT["Control Trial + SKU Entitlement<br/>reglaSkuParaRuta + canWriteAnySku"]

    ENT -->|"REST interno (563 rutas API)"| DB["Prisma / Supabase<br/>whereEmpresa(empresaId)"]

    ENT -->|"SOAP Fiscal (AFIP / ARCA / ARBA)"| CERT["DB: .crt y .key cifrados por empresaId<br/>+ ConfigFiscalEmpresa"]
    CERT --> WSAA["wsaa-service.ts<br/>Firma PKCS#7 (node-forge)<br/>Caché TA: cuit:service:entorno (12h)"]
    WSAA -->|"Llamada SOAP aislada por CUIT"| AFIP["Web Services AFIP / ARCA<br/>wsfe · wsfex · wsfecred<br/>wscdc · padron_a5 · padron_a13"]
    WSAA -.->|"Caída AFIP / sin red"| CAEA["Contingencia CAEA + cola offline"]

    WH["Webhooks externos<br/>Mercado Pago · Stripe · MercadoLibre"] -->|"Firma HMAC / secret + empresaId"| DB
```

### 2.1 Cómo funciona el REST por Tenant
1. **Validación de borde (`middleware.ts`):** deja pasar únicamente la lista explícita `RUTAS_PUBLICAS` (`/api/health`, `/api/auth/*`, `/api/webhooks/*`, `/api/public/*`, `/api/cron/*`, etc.) y exige cookie/bearer JWT para rutas protegidas y `/claver-cloud/*`.
2. **Guardia central (`lib/auth/empresa-guard.ts`):** `getAuthContext(request)` extrae `empresaId`, `userId`, `email` y `rol` **directamente del JWT firmado** (nunca del body ni de query params).
3. **Enforcement comercial en mutaciones:** en `POST`, `PUT`, `PATCH`, `DELETE`, `getAuthContext` evalúa `reglaSkuParaRuta(pathname, method)` y `canWriteAnySku(empresaId, skus)` devolviendo `403 SKU_ENTITLEMENT_DENIED` si el tenant no tiene el módulo habilitado.
4. **Aislamiento en consultas:** todas las consultas Prisma deben filtrar por `whereEmpresa(auth.empresaId)`.
5. **REST hacia/desde sistemas externos:**
   - Webhooks por tenant: ej. `/api/webhooks/mercadolibre/[empresaId]` (autenticado por `ML_WEBHOOK_SECRET`), `/api/webhooks/mercadopago` (firma `MP_WEBHOOK_SECRET`), `/api/webhooks/stripe` (`STRIPE_WEBHOOK_SECRET`).
   - Puente Enterprise Protheus: cada tenant configura su conexión REST/AdvPL (`CLVINV01.PRW`, `/api/protheus-invest/*`) aislada por `empresaId`.

### 2.2 Cómo funciona el SOAP por Tenant (AFIP / ARCA y ARBA)
1. **Certificados independientes en DB:** cada empresa sube su propio `.crt` y `.key` desde `/dashboard/configuracion` (`/api/afip/subir-certificados`). La clave privada se almacena cifrada y se descifra en memoria con `decryptPrivateKeyIfNeeded` ([`lib/afip/cert-utils.ts`](../../lib/afip/cert-utils.ts)).
2. **Contexto fiscal por empresa:** [`lib/afip/fiscal-context.ts`](../../lib/afip/fiscal-context.ts) lee `ConfigFiscalEmpresa` + `inscripcionesIIBB` para determinar jurisdicción y si el emisor es agente de percepción de IVA/IIBB.
3. **Autenticación WSAA aislada por CUIT:** [`lib/afip/wsaa-service.ts`](../../lib/afip/wsaa-service.ts) genera un TRA XML, lo firma en PKCS#7 attached (`node-forge`) con el certificado de esa empresa y cachea el Ticket de Acceso (`TA`) por 12 horas (con renovación preventiva 5 min antes) bajo la clave **`${cuit}:${service}:${entorno}`**.
4. **Servicios SOAP soportados por tenant:** `wsfe` (Factura A/B/C), `wsfex` (Exportación), `wsfecred` (FCE MiPyME), `wscdc` (constatación de comprobantes), `ws_sr_padron_a5` y `ws_sr_padron_a13` (padrón), además de **ARBA COT** (`arba-cot-client.ts`) y **contingencia CAEA** (`caea-service.ts` + `offline-queue-service.ts`).

---

## 3. Diagramas de Flujo de Emisión de Reportes

### 3.1 Reportes Normativos e Impositivos (AFIP · ARBA · Convenio Multilateral)

```mermaid
flowchart TD
    SRC["Operaciones del Tenant (empresaId)<br/>Facturas emitidas · Compras · NC/ND<br/>Retenciones · Percepciones · ConfigFiscalEmpresa"] --> PRE["Pre-presentación<br/>lib/impuestos/pre-presentacion-service.ts<br/>Valida CUITs, CAE faltantes, alícuotas y totales"]

    PRE -->|"Detecta errores"| FIX["Alerta accionable al contador / dueño<br/>(corrección antes de exportar)"]
    PRE -->|"Validación OK"| GEN["Motor Normativo por Régimen"]

    GEN --> IVA["Libro IVA Ventas / Compras<br/>Libro IVA Digital (RG 4597)<br/>lib/impuestos/iva-service.ts"]
    GEN --> CITI["CITI Compras / Ventas<br/>lib/impuestos/citi-service.ts"]
    GEN --> IIBB["IIBB y SIFERE<br/>lib/impuestos/iibb-service.ts<br/>sifere-export-service.ts"]
    GEN --> SIC["SICORE Retenciones<br/>lib/impuestos/sicore-service.ts"]
    GEN --> PACK["Pack Contador Mensual<br/>lib/impuestos/pack-contador-service.ts"]

    IVA --> EXP["Archivos listos para organismo<br/>TXT normativo · CSV · PDF · ZIP"]
    CITI --> EXP
    IIBB --> EXP
    SIC --> EXP
    PACK --> EXP
```

### 3.2 Estados de Situación Contable y BI Operativo (`Clav Sheets`)

```mermaid
flowchart TD
    EVT["Eventos de Negocio (empresaId)<br/>Ventas · Compras · Cobros · Pagos · Caja · Stock"] --> HOOK["Hooks Contables<br/>factura-hooks.ts · plantilla-asiento-service.ts"]
    MAN["Asientos Manuales + Cierre / Inflación<br/>periodo-fiscal-service.ts · inflacion-service.ts"] --> AS

    HOOK --> AS["Libro Diario / Asientos<br/>asiento-service.ts<br/>MovimientoContable + CuentaContable"]

    AS --> EECC["Estados Financieros<br/>lib/contabilidad/estados-financieros-service.ts"]
    EECC --> BG["Balance General<br/>(Estado de Situación Patrimonial)<br/>Activo = Pasivo + PN + Resultado"]
    EECC --> ER["Estado de Resultados<br/>Ingresos - Egresos = Resultado Neto"]
    EECC --> SS["Balance de Sumas y Saldos<br/>+ Libro Mayor por cuenta"]

    AS --> BI["Clav Sheets BI<br/>POST /api/reporting/execute<br/>requireSheetsExecute + executeReport(body, empresaId, rol)"]
    BI --> AUD["Auditoría de acceso<br/>ReporteAuditoriaAcceso"]
    BI --> DASH["Dashboards / Pivots / Export CSV-Excel<br/>+ Links compartibles por token"]
```

---

## 4. Matriz de Reportes: Claver Hoy vs. ERPs de Referencia

Comparativo frente a **SAP Business One**, **Odoo Enterprise**, **TOTVS Protheus**, **Tango Gestión** y **Colppy / Xubio / Bind**:

### 4.1 Reportes Normativos e Impositivos (Argentina)

| Reporte | Claver hoy | Referencia ERP | Prioridad |
|---|---|---|---|
| Libro IVA Ventas y Compras | ✅ `/api/impuestos/libro-iva-*` | Todos | — |
| Libro IVA Digital (RG 4597) | ✅ `/api/impuestos/libro-iva-digital` | Tango, Colppy, Bind | — |
| CITI Compras / Ventas | ✅ `/api/impuestos/citi` | Tango, Protheus | — |
| IIBB + Exportación SIFERE | ✅ `/api/impuestos/iibb`, `/sifere/exportar` | Tango, Colppy | — |
| SICORE (Retenciones) | ✅ `/api/impuestos/sicore` | Tango, Protheus | — |
| Pre-presentación + Pack Contador | ✅ `/api/impuestos/pre-presentacion`, `/pack-contador` | Colppy, Xubio | — |
| ARBA COT (Remitos) | ✅ `lib/afip/arba-cot-client.ts` | SAP B1, Protheus, Tango | — |
| **SIRE (F.2004 — Certificados retención IVA/Ganancias)** | ❌ Falta | Tango, Colppy, Protheus | **P1** |
| **TXT Percepciones por jurisdicción (ARBA / AGIP / API Santa Fe)** | ⚠️ Parcial | Tango, Protheus | **P1** |
| **Monitor de Recategorización Monotributo (12 meses móviles)** | ❌ Falta | Xubio, Colppy | **P1** |
| **Libro de Sueldos Digital (LSD / F.931)** | ❌ Falta | Tango Sueldos, Protheus | **P2** |
| **Libros Rubricados con foliado (Diario / Inventario y Balances IGJ)** | ❌ Falta | Tango, Protheus | **P2** |

### 4.2 Estados Contables (RT 8 / RT 9 / RT 6)

| Reporte | Claver hoy | Referencia ERP | Prioridad |
|---|---|---|---|
| Estado de Situación Patrimonial (Balance General) | ✅ `/api/contabilidad/balance-general` | Todos | — |
| Estado de Resultados | ✅ `/api/contabilidad/estado-resultados` | Todos | — |
| Balance de Sumas y Saldos | ✅ `/api/contabilidad/balance-sumas` | Todos | — |
| Libro Mayor por cuenta | ✅ `/api/contabilidad/libro-mayor` | Todos | — |
| Ajuste por Inflación (RECPAM) | ✅ `/api/contabilidad/inflacion` | Tango, Protheus | — |
| Activos Fijos / Amortizaciones | ✅ `/api/contabilidad/activos-fijos` | SAP B1, Odoo, Protheus | — |
| **Estado de Flujo de Efectivo (EFE directo e indirecto)** | ❌ Falta | SAP B1, Odoo, Protheus | **P1** |
| **Estado de Evolución del Patrimonio Neto (EEPN)** | ❌ Falta | Tango, Protheus | **P2** |
| **EECC Comparativos (año vs. año) y Bimonetarios (ARS / USD)** | ❌ Falta | SAP B1, Odoo, Protheus | **P1** |
| **Anexos Contables (Bienes de Uso, CMV, Gastos por función)** | ❌ Falta | Tango, Protheus | **P2** |
| **Consolidación Multi-Empresa / Multi-Sucursal** | ❌ Falta | SAP B1, Odoo, Protheus | **P2** |

### 4.3 Reportes Gerenciales y Operativos (los que retienen al dueño PyME)

| Reporte | Claver hoy | Referencia ERP | Prioridad |
|---|---|---|---|
| Reportes dinámicos / Pivot / Dashboards compartibles | ✅ `Clav Sheets` (`/api/reporting/*`) | Odoo, SAP Analytics | — |
| Centros de Costo | ✅ `/api/contabilidad/centros-costo` | Todos | — |
| **Aging de Cuentas por Cobrar y Pagar (0–30 / 31–60 / 61–90 / +90 d)** | ❌ Falta | SAP B1, Odoo, Tango | **P0** |
| **Cash Flow Proyectado 30 / 60 / 90 días** (cheques + cuotas + CxC/CxP) | ❌ Falta | SAP B1, Colppy, Bind | **P0** |
| **Valuación de Inventario (PPP/FIFO) + Rotación ABC y capital inmovilizado** | ⚠️ Parcial | SAP B1, Odoo, Tango | **P1** |
| **Margen real por producto, cliente, vendedor y sucursal** | ⚠️ Parcial | SAP B1, Odoo, Bind | **P1** |
| **Conciliación Bancaria automática (extracto vs. mayor banco)** | ⚠️ Parcial | Odoo, Colppy, Xubio | **P1** |

---

## 5. Dónde Hacer Hincapié para que las Empresas Prosperen Digitalmente en Claver

Hoy una PyME argentina no quiebra por "no tener un ERP con 40 módulos": **quiebra o se estanca por falta de caja, falta de visibilidad de margen, ventas perdidas por desorden, atraso impositivo o miedo a digitalizarse.**

Para que Claver sea el **espacio donde una empresa prospera digitalmente** (y no solo un software para anotar tickets), hay que concentrar el esfuerzo en **6 pilares concretos**:

### Pilar 1 — Liquidez y Caja Real (que entre la plata más rápido)
- **Por qué importa:** Es el dolor #1 de cualquier comercio, oficio, gym o distribuidora en Argentina.
- **Dónde poner foco:**
  1. Lanzar **Aging de CxC/CxP** y **Cash Flow Proyectado a 30/60/90 días** en la pantalla principal del dueño.
  2. Cerrar el loop **venta/presupuesto/cuota → link Mercado Pago o transferencia → conciliación automática en caja** con recordatorio por WhatsApp en 1 clic.
  3. Medir y mostrar al dueño un número irresistible: *"Este mes Claver te ayudó a recuperar $X en saldos vencidos"*.

### Pilar 2 — Decisiones en 10 Segundos (menos pantallas, más claridad)
- **Por qué importa:** Un dueño de pyme no tiene tiempo de aprender 206 pantallas. Si entra y ve un menú de 40 módulos, abandona en la semana 1.
- **Dónde poner foco:**
  1. **Segmentación estricta del sidebar:** máximo **6–7 ítems visibles por rubro** (el resto se activa bajo demanda desde `/dashboard/apps`).
  2. **Tablero "Buen Día" accionable por rubro:** 4 números vitales arriba (Caja de hoy, Ventas vs. semana pasada, Morosos a cobrar, Stock crítico/Margen) + **1 botón de acción al lado de cada alerta** (*Cobrar*, *Reponer*, *Actualizar precio*, *Renovar*).
  3. Unificar visualmente las 5 pantallas críticas del día 1 (`caja`, `cuentas-cobrar`, `cuentas-pagar`, `cheques`, `configuracion`) al kit de `DESIGN.md` (`PageShell` + `StatusBadge`).

### Pilar 3 — Motor de Ventas Digitales Conectado al Stock
- **Por qué importa:** Prosperar digitalmente significa **vender más**, no solo registrar mejor lo que ya vendés.
- **Dónde poner foco:**
  1. Que todo comercio que carga 10 productos tenga en 1 clic su **catálogo/tienda pública (`/tienda/[slug]`)** compartible por WhatsApp e Instagram con stock real sincronizado.
  2. Para mayoristas/ferreterías/distribuidoras: empujar el **Portal B2B por CUIT (`/portal`)** para que sus clientes carguen pedidos solos 24/7 sin saturar el WhatsApp del vendedor.
  3. Para oficios y servicios: estandarizar el **presupuesto en 3 opciones (`/p/trabajo/[token]`)** con seña online como estándar de ventas que sube el ticket promedio.

### Pilar 4 — Alianza Real con el Contador (tranquilidad fiscal sin fricción)
- **Por qué importa:** En Argentina, el contador es el asesor de confianza #1 de la PyME. Si el contador ama Claver, te recomienda clientes todos los meses.
- **Dónde poner foco:**
  1. Completar el **Pack Contador** con **SIRE**, **TXT de percepciones por jurisdicción**, **Monitor de tope Monotributo** y **Estado de Flujo de Efectivo**.
  2. Dar al rol `contador` un **portal multi-cliente limpio** donde descarga el cierre mensual de todos sus clientes en 1 clic y controla alertas de AFIP/ARCA antes del vencimiento.
  3. Conectar esto directo con el **Programa Partners (`/claver/partners`)** (30% N1 / 5% N2) para que el canal contable sea el motor de adquisición orgánica.

### Pilar 5 — Adopción sin Abandono (de 0 a operando en 1 día)
- **Por qué importa:** La mayoría de los SaaS PyME pierden al 60% de los usuarios antes del día 7 por pantallas vacías y falta de guía.
- **Dónde poner foco:**
  1. **Checklist guiado de primeros 3 pasos** dentro del dashboard de cada rubro (no pantallas vacías).
  2. **Barra fija "Crear mi cuenta con este pack"** dentro de toda demo + **Modo Visita (`/claver-cloud/visita`)** para tablet con QR que crea la cuenta real en el celular del dueño en 60 segundos.
  3. **Playbook de retención día 7 / día 30** (alertas de uso bajo al analista en Claver Cloud antes de que el cliente se dé de baja).

### Pilar 6 — Escala Técnica Confiable (de kiosco a empresa mediana sin cambiar de sistema)
- **Por qué importa:** Que una empresa que empieza con la libreta gratis pueda crecer a 3 sucursales, facturación AFIP, contabilidad formal y portal B2B sin migrar jamás.
- **Dónde poner foco:**
  1. Cerrar los últimos gaps de aislamiento en esquema (`@@unique([empresaId, codigo])` en `DispositivoIoT` y los 6 maestros de Distribuidora `DL-1`).
  2. Mantener **CI 100% verde** (ya arreglamos los 4 tests heredados) y avanzar hacia quitar `ignoreBuildErrors: true` de `next.config.ts`.
  3. Formalizar la capa SaaS (facturación automática de Claver al suscriptor, SLA publicado, política de backup/exportación de datos para que el cliente sepa que sus datos siempre son suyos).

---

## 6. Hoja de Ruta Priorizada (Próximos 90 Días)

| Horizonte | Entregas de mayor impacto | Resultado esperado |
|---|---|---|
| **Días 1–30 (Conversión y Liquidez)** | 1) **Aging CxC/CxP** + **Cash Flow 30/60/90 d**.<br/>2) Sidebar segmentado a máx. 6 ítems por rubro + barra "Crear mi cuenta" en demos.<br/>3) Modo Visita en tablet (`/claver-cloud/visita`) + limpieza de las landings dark restantes. | Más demos convertidas a trial y mayor retención en el primer mes. |
| **Días 31–60 (Canal Contadores y Ventas Digitales)** | 1) **Estado de Flujo de Efectivo (EFE)** + **Monitor Monotributo** + **SIRE**.<br/>2) Activación 1-clic de Tienda B2C (`/tienda/[slug]`) y Portal B2B (`/portal`) desde el onboarding.<br/>3) Checklist de primeros 3 pasos en todos los packs PRD §3.1. | Los contadores adoptan Claver como herramienta propia y los comercios generan ventas nuevas dentro de la plataforma. |
| **Días 61–90 (Escala Enterprise y Blindaje)** | 1) **EECC comparativos / bimonetarios (ARS/USD)** + **EEPN** + **Valuación/Rotación ABC de stock**.<br/>2) Unique compuestos `DL-1` + `DispositivoIoT` y limpieza de `ignoreBuildErrors`.<br/>3) Facturación SaaS automática de Claver + SLA publicado. | Plataforma lista para escalar tanto en volumen PyME como en empresas medianas sin deuda técnica ni legal. |
