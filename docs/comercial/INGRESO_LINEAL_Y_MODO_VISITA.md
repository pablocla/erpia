# Ingreso lineal a claver.com.ar + Modo Visita en tablet

**Fecha:** 4 de diciembre de 2026
**Para:** Pablo Clavero
**Relacionados:** [`REVISION_VISUAL_Y_CENTRALIZACION_LANDINGS.md`](./REVISION_VISUAL_Y_CENTRALIZACION_LANDINGS.md) (inventario de landings), [`ESTUDIO_RUBROS_ESCALABILIDAD_Y_VENTA.md`](./ESTUDIO_RUBROS_ESCALABILIDAD_Y_VENTA.md) (qué rubros vender), [`docs/GO_LIVE_PRD.md`](../GO_LIVE_PRD.md) (qué se promete).

---

## 0. La idea en una línea

> **El software se vende solo en la web. La tablet sirve para mostrarlo en el local. Y lo que se muestra en la tablet es el mismo producto que el cliente usa en producción.**

Tres reglas que ordenan todo el documento:

1. **Una persona, una puerta.** Cada tipo de usuario entra por un solo lugar y llega a su pantalla de trabajo sin elegir entre opciones que no le corresponden.
2. **La demo no es otro producto.** Demo, trial y producción corren el mismo código. La demo es una empresa aislada con datos de ejemplo, nada más.
3. **El analista no vende puerta a puerta, muestra.** La venta se cierra con un QR que el dueño escanea en su propio celular. El alta la hace él, no el analista.

---

## 1. Diagnóstico: por qué hoy no es lineal

Lo que encontré en el código, no opiniones.

| # | Problema | Dónde | Efecto |
|---|---|---|---|
| 1 | La home `/` es el **Holding** (Soft · Energy · Infra · Blockchain). 3 de las 4 tarjetas no son el software | [`app/page.tsx`](../../app/page.tsx), [`holding-home.tsx`](../../components/works/holding-home.tsx) | El dueño de un kiosco llega y no ve su problema. Tiene que adivinar que "Soft" es lo suyo |
| 2 | Hay **5 puertas que compiten** por el mismo visitante PyME: `/software`, `/erp`, `/f`, `/f/servicios`, `/claver/claverp` | ver inventario en el doc de revisión visual | Cada campaña inventa su puerta. No hay un camino canónico |
| 3 | El **login es una sola pantalla para todos**: dueño, cajero, analista, cliente Protheus (`/tenant`) y demo, con el link a Protheus escondido en letra chica | [`app/login/page.tsx`](../../app/login/page.tsx#L295) | El analista y el cliente comparten pantalla. Nada mal en sí, pero no hay señal de "estás en el lugar correcto" |
| 4 | El ruteo post-login **sí está bien resuelto** (`analista_claver` → Cloud, `cajero` → POS, `mozo` → hospitalidad, dueño → golden path del rubro) | [`lib/auth/home-redirect.ts`](../../lib/auth/home-redirect.ts) | Esto es una fortaleza. El problema está antes del login, no después |
| 5 | La demo **arma una empresa nueva cada vez** (15–40 s en frío) | [`app/api/onboarding/industry-demo/route.ts`](../../app/api/onboarding/industry-demo/route.ts) | Frente a un dueño en el mostrador, 40 s de spinner matan la visita |
| 6 | Existe un **pool de demos pre-calentadas** pero **nadie lo dispara**: `/api/cron/prewarm-demos` no está en `vercel.json` (que está vacío) ni en ningún workflow de GitHub | [`app/api/cron/prewarm-demos/route.ts`](../../app/api/cron/prewarm-demos/route.ts) | El pool está vacío. Siempre cae al camino lento |
| 7 | El pool pre-calienta `almacen`, `kiosco`, `pos`, `servicios`. **`pos` y `servicios` no son ids válidos** de `industry-templates` (el id real es `servicios_pro`). Faltan `ferreteria` y `gimnasio`, que son puertas Tier A | mismo archivo, `CRITICAL_INDUSTRIES` | Aunque se dispare, 2 de los 4 no sirven y faltan los que más se venden |
| 8 | **Seguridad:** el bypass de rate limit de demos tiene un secreto por defecto escrito en el código (`"bypass_demo_rate_limit_123"`) si falta `QA_DEMO_SECRET` | [`industry-demo/route.ts`](../../app/api/onboarding/industry-demo/route.ts#L26) | Cualquiera que lea el repo puede crear empresas demo sin límite y llenar la base |
| 9 | No encontré **limpieza de empresas demo** (`demo-xxxx@claver.com.ar`) | búsqueda en `app/api`, `lib`, `scripts` | La base crece con empresas huérfanas cada vez que alguien prueba |
| 10 | Ya existen piezas buenas para la tablet que **no están conectadas entre sí**: modo `?present=1` (sidebar limpio), switcher de "Actores" (ver como cajero/mozo) y switcher de rubros solo para analistas | [`demo-presentation.ts`](../../lib/comercial/demo-presentation.ts), [`preview-experience.ts`](../../lib/auth/preview-experience.ts), [`preview-experience-catalog.ts`](../../lib/auth/preview-experience-catalog.ts) | El 70% del Modo Visita ya está construido. Falta la pantalla que lo une |

---

## 2. Los segmentos y su camino lineal

Seis tipos de persona entran a claver.com.ar. Cada uno tiene **una entrada, un camino y un destino**.

```mermaid
flowchart TD
    W["claver.com.ar"] --> PY["Dueño PyME que no es cliente"]
    W --> CL["Cliente que ya opera"]
    W --> EM["Empleado del cliente"]
    W --> AN["Analista Claver"]
    W --> PA["Partner o contador"]
    W --> EN["Enterprise: Protheus o Works"]

    PY --> PY1["Elige su problema en la home"]
    PY1 --> PY2["Demo de su rubro en 1 toque"]
    PY2 --> PY3["Crear cuenta con el mismo pack"]
    PY3 --> PY4["Golden path del rubro"]

    CL --> CL1["Ingresar"]
    CL1 --> CL2["Golden path de su rubro"]

    EM --> EM1["Ingresar o invitación Google"]
    EM1 --> EM2["Pantalla de su rol: POS, mesas, agenda"]

    AN --> AN1["Ingresar"]
    AN1 --> AN2["Claver Cloud"]
    AN2 --> AN3["Modo Visita en tablet"]

    PA --> PA1["/partners"]
    PA1 --> PA2["Alta partner y link con ref"]

    EN --> EN1["Footer o /empresas"]
    EN1 --> EN2["/protheus o /works"]
```

### 2.1 Dueño PyME que todavía no es cliente (el 90% del tráfico)

| Paso | Qué ve | Ruta | Estado hoy |
|---|---|---|---|
| 1. Llega | Home con **3 problemas**, no 4 empresas del holding: "Me deben plata" (fiado/kiosco) · "Vendo en mostrador" (ferretería/POS) · "Hago trabajos o cobro cuotas" (oficios/gym) | `/` | Hoy es Holding. **Cambiar** |
| 2. Elige su problema | Una landing de una pantalla con la promesa honesta del pack y **un solo botón: "Probalo con datos de tu rubro"** | `/f`, `/f/servicios`, `/soluciones/[rubro]` | Existen, con estéticas distintas |
| 3. Prueba | Entra a la demo del rubro ya armada, sin registrarse | `/demo/[industryId]` | Existe, lenta en frío |
| 4. Se registra | Banner fijo dentro de la demo: "¿Te sirve? Guardá tu cuenta con este mismo pack". Google o email. Sin tarjeta | `/login/register?activar=<sku>` | Existe (`activarRegisterHref`) |
| 5. Opera | Llega al golden path de su rubro, con checklist de primer día | `/dashboard/fiado`, `/dashboard/pos`, `/dashboard/membresias`, etc. | Existe (`home-redirect.ts`) |

**Lo que no ve:** Claver Cloud, Works, Protheus, Clavergrow, 31 apps, 47 rubros. Todo eso vive un clic más abajo o en el footer.

### 2.2 Cliente que ya opera en Claver

| Paso | Ruta | Comportamiento |
|---|---|---|
| Entra a claver.com.ar | `/` | Si tiene sesión válida, el botón del header dice **"Ir a mi negocio"** en vez de "Empezar gratis" |
| Ingresa | `/login` | Google o email |
| Llega | golden path de su rubro | Ya resuelto por `resolvePostLoginPathAsync` |

Mejora concreta: si hay cookie de sesión, `/` debería mostrar el acceso directo arriba. El cliente que paga no tiene por qué ver el pitch comercial cada vez que entra.

### 2.3 Empleado del cliente (cajero, mozo, vendedor, profesional)

| Paso | Ruta | Comportamiento |
|---|---|---|
| Recibe invitación | mail / WhatsApp del dueño | Invitación con Google ya implementada ([`GOOGLE_AUTH_USUARIOS.md`](../funcional/GOOGLE_AUTH_USUARIOS.md)) |
| Ingresa | `/login` | Mismo login |
| Llega | pantalla de su rol | `cajero` → `/dashboard/pos`, `mozo` → `/dashboard/hospitalidad`, `profesional` → `/dashboard/agenda`, `vendedor_ruta` → `/vendedor` |

Mejora concreta: un link corto por local, `claver.com.ar/<slug-del-negocio>`, que abra el login con el logo del comercio. Ya existe el patrón en `/tenant/[slug]/login` para Protheus; se puede reutilizar para todos.

### 2.4 Analista Claver

| Paso | Ruta | Comportamiento |
|---|---|---|
| Ingresa | `/login` (o un acceso directo `/cloud`) | Su email está en `CLAVER_ANALYST_EMAILS` |
| Llega | `/claver-cloud` | Ya resuelto |
| Trabaja | `/claver-cloud/tenants`, `/go-live`, `/implementation`, `/demo-health`, `/partners`, `/billing` | Existe |
| Sale a la calle | **`/claver-cloud/visita`** (nuevo, ver sección 3) | No existe todavía |

### 2.5 Partner o contador

| Paso | Ruta | Comportamiento |
|---|---|---|
| Entra | `/partners` (alias de `/claver/partners`) | Calculadora de comisión ya existe |
| Se da de alta | registro partner | Recibe su link `?ref=` |
| Refiere | comparte `/f?ref=...`, `/f/servicios?ref=...` o su QR | `landingFRegisterHref(ref)` ya lo arrastra |

Falta que el `?ref=` sobreviva también al paso por `/demo` (hoy se pierde si el prospecto entra a la demo antes de registrarse).

### 2.6 Enterprise (Protheus, Works)

No compiten con la home PyME. Viven en el footer y en un `/empresas` (o se dejan en `/protheus`, `/energy`, `/infra`, `/blockchain`). El holding deja de ser la puerta principal y pasa a ser una página "Grupo Claver" para quien la busca.

---

## 3. Modo Visita: la tablet en el local

### 3.1 Qué tiene que pasar en el mostrador

El analista entra a un negocio. En **menos de 10 segundos** tiene que estar mostrando el sistema con datos de ese rubro. En **3 minutos** el dueño tiene que haber visto el golden path. Y antes de irse, el dueño escanea un QR y la cuenta queda creada **en su celular, a su nombre**.

```mermaid
sequenceDiagram
    participant A as Analista con tablet
    participant T as Tablet en Modo Visita
    participant S as Claver
    participant D as Dueño del local

    A->>T: Abre /claver-cloud/visita (sesión ya iniciada)
    T->>A: Grilla de rubros con botones grandes
    A->>T: Toca Ferretería
    T->>S: Reclama demo pre-calentada de ferreteria
    S-->>T: Empresa demo lista en menos de 2 s
    T->>D: Golden path en modo presentación
    A->>T: Cambia a vista Cajero para mostrar el POS
    D->>D: Escanea QR de alta en su celular
    D->>S: Registro con activar=pack y ref=analista
    A->>T: Toca Terminar visita
    T->>S: Descarta la demo y vuelve a la grilla
```

### 3.2 Qué ya existe y qué falta

| Pieza | Estado | Archivo |
|---|---|---|
| Demo aislada por rubro con datos de ejemplo | ✅ Existe | `industry-demo-service.ts`, 47 templates |
| Pool de demos pre-calentadas | ⚠️ Existe pero no se dispara y tiene ids mal | `prewarm-demos/route.ts` |
| Modo presentación (sidebar limpio) `?present=1` | ✅ Existe | `demo-presentation.ts` |
| Ver como otro rol (Actores: cajero, mozo) | ✅ Existe | `preview-experience.ts` |
| Cambiar de rubro sin salir (solo analistas) | ✅ Existe | `canPreviewRubros` |
| Pantalla única que junte todo para la tablet | ❌ Falta | — |
| QR de alta con `activar` + `ref` del analista | ⚠️ Las piezas existen, falta generarlo en pantalla | `activarRegisterHref`, `qrcode` ya está en `package.json` |
| Botón "Terminar visita" que limpie la demo | ❌ Falta | — |
| Registro de la visita para el pipeline comercial | ⚠️ Existe `syncPipelineFromEvent` | `comercial-funnel-service.ts` |

### 3.3 Pantalla propuesta: `/claver-cloud/visita`

Solo accesible para analistas y partners habilitados. Pensada para tablet horizontal, dedo, poca conexión.

**Pantalla 1 — Elegí el rubro**
- Grilla de 6 a 8 rubros con ícono grande, nombre y etiqueta de estado (**Listo para vender** / **Piloto**). La etiqueta sale de `resolveGoLiveTier()` en `go-live-packs.ts`, así el analista nunca muestra como cerrado algo que es piloto.
- Primera fila, siempre: Kiosco/Almacén, Ferretería, Oficios, Gimnasio. Segunda fila: Club, Bar (piloto), Taller (piloto), Veterinaria (piloto).
- Un campo opcional "Nombre del negocio" que se usa para personalizar la demo (el dueño ve su nombre arriba, no "Empresa Demo a3f9").

**Pantalla 2 — La demo**
- Abre el golden path del rubro con `?present=1`.
- Barra inferior fija, solo visible para el analista, con 4 botones:
  1. **Vista dueño / Vista cajero** (usa el switcher de Actores existente)
  2. **Guion** (abre un panel lateral con los 3 pasos a mostrar en ese rubro)
  3. **QR de alta** (pantalla completa con el QR)
  4. **Terminar visita**

**Pantalla 3 — QR de alta**
- QR grande que apunta a `/login/register?activar=<sku-del-pack>&ref=<codigo-analista>&rubro=<id>&negocio=<nombre>`.
- Debajo, en letra grande: el precio del pack **+ IVA**, qué incluye y qué no (de `promesaOk` / `promesaNo` de `go-live-packs.ts`). Esto evita que el analista prometa de más.

**Pantalla 4 — Terminar visita**
- Formulario de 3 campos: ¿se registró? / ¿quedó interesado? / nota libre. Va al pipeline comercial.
- Descarta la empresa demo y vuelve a la grilla.

### 3.4 Guion de 3 minutos por rubro

Que el panel "Guion" muestre esto. Salido de `GO_LIVE_PRD.md` §3.1, para que lo que se dice sea lo que el producto hace.

| Rubro | Minuto 1 | Minuto 2 | Minuto 3 | No decir |
|---|---|---|---|---|
| Kiosco / Almacén | Anotar un fiado a "Pérez" | Cobrar parcial y ver el saldo | Abrir caja y vender en el POS | "Funciona sin internet siempre" |
| Ferretería | Buscar producto por código y vender | Venta en cuenta corriente | Ver stock bajo | "Corte por metro", "multi-depósito" |
| Oficios | Armar presupuesto en 3 niveles | Abrir el link que ve el cliente | Ver la seña cobrada en caja | "Cuadrillas", "contratos", "dictado por voz" |
| Gimnasio / Club | Alta de socio con plan | Ver morosos en semáforo | Cobrar la cuota en caja | "Molinete", "débito automático" |
| Bar (piloto) | Abrir mesa y cargar comanda | Ver el pedido en cocina | Cobrar con QR de Mercado Pago | "Carta QR con pedido", "dividir cuenta" |
| Taller (piloto) | Crear orden con el auto | Marcar listo y mandar WhatsApp | Facturar la orden | "Software de taller completo" |
| Club Cannábico / ONG (piloto) | Ver padrón de socios con semáforo REPROCANN y cupo mensual | Registrar dispensa con control de cupo y mandar WhatsApp rápido al socio | Mostrar pestañas de Insumos/Compras, Ventas/Aportes y Cultivo ONG todo en un panel | "Integración automática con API oficial de REPROCANN" |

### 3.5 Qué pasa si no hay señal en el local

- La tablet carga la demo **antes** de entrar (el analista elige rubro en la vereda).
- El service worker (`/sw.js`, Serwist) ya cachea la app. Hay que verificar que el golden path de cada rubro funcione con la cola offline del POS.
- El QR no necesita conexión de la tablet: se genera en el cliente. El dueño lo abre con su propio celular y su propio plan de datos.

---

## 4. De la demo a producción, sin cambiar de sistema

```mermaid
flowchart LR
    D["Demo<br/>empresa aislada<br/>datos de ejemplo"] -->|"QR o botón Crear cuenta"| T["Trial<br/>empresa del dueño<br/>sus datos"]
    T -->|"Checklist §6 firmado"| P["Producción<br/>pago Mercado Pago<br/>AFIP real si aplica"]
```

| Etapa | Qué es en el sistema | Qué tiene que estar listo |
|---|---|---|
| Demo | `Empresa` con email `demo-xxxx@claver.com.ar`, datos seed, sesión JWT corta | Pool pre-calentado, limpieza automática a las 24 h |
| Trial | `Empresa` real del dueño, mismo pack (`activar`), sin tarjeta | Golden path con checklist de primer día y empty states con CTA |
| Producción | Misma empresa, suscripción `authorized` en MP | `/api/go-live/status` → `go: true`, checklist §6 de `GO_LIVE_PRD.md` |

**Decisión a tomar:** ¿la demo se puede "convertir" en la cuenta del dueño (conservando lo que cargó durante la visita) o siempre arranca vacía? Recomiendo **arrancar vacía con los datos de ejemplo opcionales**: es más simple, no mezcla datos ficticios con reales y evita problemas fiscales.

---

## 5. Crítica visual honesta

Esto es lo que yo cambiaría, en orden de impacto.

### 5.1 Lo que está mal

1. **No hay una identidad, hay seis.** El que entra por `/software` ve fondo negro con verde esmeralda. El que entra por `/f` ve fondo crema con naranja. El que entra por `/` ve degradés violeta, ámbar y celeste. Parecen tres empresas distintas. Para un comercio que te va a confiar su caja y su AFIP, eso resta.
2. **El fondo negro no es la cara correcta para este cliente.** `bg-slate-950` con brillos y blur es la estética de una startup de IA de San Francisco. El dueño de una ferretería de Rosario no se ve ahí. `PRODUCT.md` lo dice explícito: "Look startup US 2024 que no transmite seriedad fiscal argentina" está en la lista de lo que no hay que hacer.
3. **Hay demasiado texto antes del botón.** Las landings explican el producto entero antes de dejarte probarlo. Para este público, el producto se entiende tocándolo, no leyendo.
4. **Los mockups son dibujos, no el producto.** Las tarjetas de "Pérez $12.000" están hechas a mano en HTML. Una captura real de la pantalla de fiado (o mejor, un video de 6 segundos) vende más y no se desactualiza cuando cambia el producto.
5. **Mucha sub-marca.** ClavERP, Claverp, Claver Soft, AutoPool, Works, Clavergrow, ClaverNet, Claver Cloud. El cliente PyME necesita escuchar una sola palabra: **Claver**.

### 5.2 Lo que propongo

| Decisión | Por qué |
|---|---|
| **Fondo claro, siempre, en todo lo comercial.** Los tokens ya existen en `globals.css` (`--background`, `--landing-cta`, `--landing-accent`). Oscuro solo como bloque de contraste puntual | Coincide con el producto real (el dashboard es claro). Lo que ves en la web es lo que ves al entrar |
| **Una sola marca visible: Claver.** El resto son nombres internos o secciones | Un nombre se recuerda. Ocho no |
| **Fraunces para títulos, Manrope para todo lo demás.** Sacar la Inter que todavía aparece | Ya está definido en `DESIGN.md`, solo hay que cumplirlo |
| **Un color de acción y uno solo** (`--landing-cta`) | Que el ojo sepa siempre dónde tocar |
| **Capturas y videos cortos del producto real** en vez de mockups dibujados | Honestidad y menos mantenimiento |
| **Hero de una línea + un botón.** "¿Te deben plata? Anotalo en el celu." → **Probalo con tu rubro** | El dueño decide en 5 segundos |
| **El header es el mismo en todas las páginas**, con dos modos: completo (home, catálogo) y enfocado (landings de campaña) | Fin de las seis barras de navegación |
| **La tablet usa el mismo sistema visual que el dashboard**, con botones de 48 px mínimo | El dueño ve el producto tal cual lo va a usar |

---

## 6. Plan de trabajo

Ordenado para que cada fase deje algo usable.

### Fase 0 — Arreglos que no pueden esperar (medio día)

| Ticket | Qué | Archivo |
|---|---|---|
| V0-1 | Sacar el secreto por defecto del bypass de demos. Si falta `QA_DEMO_SECRET`, no hay bypass | `app/api/onboarding/industry-demo/route.ts` |
| V0-2 | Corregir `CRITICAL_INDUSTRIES`: `almacen`, `kiosco`, `ferreteria`, `servicios_pro`, `gimnasio` | `app/api/cron/prewarm-demos/route.ts` |
| V0-3 | Programar el prewarm en `.github/workflows/cron-dispatcher.yml` (cada 15 min alcanza) | workflow |
| V0-4 | Cron de limpieza: borrar empresas `demo-*@claver.com.ar` con más de 24 h, no reclamadas por registro | nuevo `app/api/cron/purge-demos/route.ts` |

### Fase 1 — Ingreso lineal (2 a 3 días)

| Ticket | Qué |
|---|---|
| V1-1 | `/` pasa a ser la home PyME con 3 problemas. El holding se mueve a `/grupo` (o al footer) |
| V1-2 | Header unificado con modo completo y modo enfocado. Si hay sesión, el botón dice "Ir a mi negocio" |
| V1-3 | Banner "Guardá tu cuenta con este pack" fijo dentro de toda demo, con `activar` y `ref` |
| V1-4 | El `?ref=` del partner sobrevive al paso por `/demo` |
| V1-5 | Redirects 301 de las puertas viejas (`/software`, `/erp`, `/claver/claverp`) a la canónica que corresponda, sin romper campañas activas |

### Fase 2 — Modo Visita (3 a 4 días)

| Ticket | Qué |
|---|---|
| V2-1 | `/claver-cloud/visita`: grilla de rubros con estado PRD / Piloto desde `go-live-packs.ts` |
| V2-2 | Barra del analista dentro de la demo: Vista dueño/cajero, Guion, QR, Terminar |
| V2-3 | QR de alta con `activar` + `ref` + `rubro` + `negocio` |
| V2-4 | Panel de guion por rubro (tabla 3.4) |
| V2-5 | "Terminar visita": registro en pipeline + descarte de la demo |
| V2-6 | Prueba en tablet real sin señal: golden path de los 4 rubros Tier A |

### Fase 3 — Unificación visual (3 a 5 días)

Ver fases 2 y 3 de [`REVISION_VISUAL_Y_CENTRALIZACION_LANDINGS.md`](./REVISION_VISUAL_Y_CENTRALIZACION_LANDINGS.md). Fondo claro, una marca, un CTA, capturas reales, template único `/soluciones/[rubro]`.

---

## 7. Decisiones que necesito de vos

1. **¿`/` deja de ser el Holding y pasa a ser la home PyME?** Recomiendo que sí. El holding puede vivir en `/grupo`.
2. **¿Quién usa la tablet?** ¿Solo analistas de Claver, o también partners/contadores? Define quién ve `/claver-cloud/visita`.
3. **¿Qué rubros van en la primera fila de la tablet?** Propuesta: Kiosco, Ferretería, Oficios, Gimnasio.
4. **¿La demo de la visita se convierte en la cuenta del dueño, o el dueño arranca de cero?** Recomiendo de cero.
5. **¿Fondo claro en todo lo comercial?** Recomiendo que sí.
6. **¿Querés que arranque por la Fase 0?** Son cuatro arreglos chicos y uno es de seguridad.
