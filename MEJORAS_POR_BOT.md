# Mejoras que propuso cada bot de rubro

**Para:** Pablo Clavero (Claver)  
**Fecha:** 3 de diciembre de 2026 (America/Buenos_Aires)  
**Fuente:** los 9 `PLAN.md` de `/workspace/claver-rubros/{servicios,ferreteria-corralon,bar,gimnasio,vet-consultorio,taller,distribuidora-logistica,hotel,iot}/`. Los `+%` y techos son **estimados** de cada plan, con la escala del tablero; no son una medición del sistema ni una promesa. Si un plan no trae un dato, acá dice «no lo dice».

Este archivo no toca código ni GitHub. Push, PR y merge siguen siendo tuyos.

## Actualizaciones del 3-dic (posteriores a varios planes)

Estas novedades no estaban cerradas en todos los planes; las dejo arriba para leer la tabla y las secciones con el estado de hoy:

- Los P0 de oficios (`updateTrabajo`), ferretería (`crearPresupuestoObra`) e historia clínica (`PATCH`) ya están arreglados en la rama `fix/p0-oficios-ferreteria-tenant` @ `e797643`. Esperan PR y tu merge.
- El G1 de taller (`OTService.crearOrden`) está en curso en `fix/p0-tenant-lote2`.
- El fix de reservas de hotel ya está en `main` @ `6ae1232`.
- Los precios se publican **más IVA**. Quedan cerradas las preguntas de IVA que aparecían en Servicios, Ferretería, Bar, Gimnasio y Vet.
- Taller Simple v1 sale **sin OT Field**, con WhatsApp `wa.me` manual (sin Twilio). El pack va en la tabla única, en el rango de ferretería, más IVA.

---

## Tabla resumen

| Bot / rubro | % actual | % objetivo (si el plan lo da) | Idea #1 de esta semana | Dueño | ¿Hay P0? |
|---|---|---|---|---|---|
| Servicios / oficios | 70% (estimado del CEO) | Techo teórico 100% (est.). Realista a corto plazo, sin depender de merges: ~80% (est.) | Cerrar aislamiento de oficios (`updateTrabajo` + tests + sacar `senaPagada` del DTO). En código ya está en `e797643`; falta PR y merge | CTO (merge: Pablo) | Sí: el plan lo marcó como posible P0. **Ya arreglado en la rama**, no está en main hasta tu merge |
| Ferretería y corralón | Ferretería 62% (tablero). Corralón 28% (est. de aplicar la fórmula; el tablero no imprime el número) | Ferretería, si salen las ideas 1–6: ~90% (est., no es promesa). Corralón con multi-depósito + preventa: ~41% (est.). Corralón no sube de 35% antes de que ferretería esté estable | Tests propios + blindaje de tenant de `FerreteriaService`. Las validaciones de `crearPresupuestoObra` ya están en `e797643`; falta PR, merge y la carpeta de tests según el criterio del plan | CTO | Sí: el plan lo tenía como hipótesis. **Ya arreglado en la rama**, espera merge |
| Bar / resto / KDS | 57% (estimado del CEO) | Si cierran #1 y #2 (visual a 2): 67% (est.). Si además cierra el pack (#4): 72% (est.). Sigue Piloto (§3.2) hasta que Producto lo mueva a §3.1 | Smoke en prod y veredicto GO/NO-GO de grabación (checklist DoD). Está bloqueado por el seed en prod | Producto (el seed lo corre Pablo) | No hay P0 de fuga abierto en el rubro (el de PIN de hotel ya está en main). Hay un **P0 de proceso**: sin seed en prod no hay demo verificada ni GO de grabación |
| Gimnasio / cuotas | 52% (estimado del CEO) | Si entra el corte de cobro + tests: 60–65% (est.). Con pasada visual: techo honesto de corto plazo 65–70% (est.). Sigue Piloto hasta un checklist §6 | Persistir el cobro manual de la cuota (y, en el mismo corte si entra, el aislamiento tenant del POST) | CTO (PR/merge: Pablo) | Posible fuga en el alta de membresía (snapshot; **no confirmada** en runtime). Si se confirma, el rubro pasaría a Bloqueado hasta el fix |
| Veterinaria y consultorio | 47% (estimado del tablero) | Techo con este plan: 80% (est.). Para pasar de ahí harían falta CI de main verde, ARPU validado + landing y visual con datos reales en prod: no están en el plan | Cerrar el P0 de `PATCH /api/historia-clinica/[id]` y tests de aislamiento. **Ya arreglado en `e797643`**; falta PR y merge | CTO (merge: Pablo) | Sí: el plan lo halló por lectura, no reproducido. **Ya arreglado en la rama**, espera merge |
| Taller mecánico | 38% (estimado; el 38% no cambia mientras G1 esté abierto) | Techo con las 8 ideas: ~79% (est.). Hito del 60% para proponer pasarlo a GO_LIVE §3.1: cerrar G1 + Código 1→2 (+8 pp) + tres ejes de +5 pp ≈ 61% (est.) | Cerrar G1 en `OTService.crearOrden` (validar producto/cliente por `empresaId` + test). **En curso** en `fix/p0-tenant-lote2` | CTO (asignado; merge: Pablo) | Sí: G1 es P0. **En curso**, no cerrado. Hasta que se mergee, el rubro no puede subir de Piloto; si se confirma en main, el semáforo sería Bloqueado |
| Distribuidora y logística | Distribuidora / WMS light: 37% (estimado, tablero), Piloto. Logística enterprise: 23% (estimado, tablero), Bloqueado | Con recorte de catálogo + SKU WMS light honesto: Distribuidora ~42% (est.), sigue Piloto. Con tests + demo + onboarding + visual se puede mirar ~52–57% (est.). Nadie pasa a «Vendible ya» sin mover GO_LIVE a §3.1, un checklist §6 y sin P0 abierto | DL-1: unique compuesto en los 6 maestros confirmados (toca schema). En paralelo, el plan pide tu OK para recortar los SKU de flota/GPS | CTO (DL-1; PR/merge: Pablo). Recorte de catálogo: CTO + Comercial, con tu decisión | Sí, de dos tipos: fuga por `@unique` globales (DL-1) y P0 comercial de plata grande (`logistics.fleet_enterprise` $480.000 y `ops.gps` $12.000 figurando disponibles sin código) |
| Hotel / reservas y cerraduras | 28% (estimado del CEO). Semáforo Bloqueado; GO_LIVE «no listado» | Con merge + CI verde + tests + seed + visual: 43% (est. del plan). Si además hay pack y precio: 53% (est.). El merge del P0, por sí solo, no cambia el puntaje; al estar <35% seguiría Bloqueado hasta que suban otros ejes | El #1 del plan era el merge de `fix/p0-reservas-tenant`. **Ya está en main `6ae1232`**. Siguiente del mismo plan: verificar en prod que el endpoint ya no entrega el PIN de otra empresa | CTO (smoke en prod). El merge ya no aplica | El P0 de PIN **ya está en main**. Sigue el riesgo de cerraduras Mock (no vender como real) y falta el smoke en prod |
| IoT / sensores de frío (y stubs Agro/cerraduras) | IoT ~23% (estimado: el tablero no imprime el número; el plan lo calculó con la fórmula). Agro y cerraduras: 5% (est.), Bloqueado (stub) | Con el loop «cadena de frío»: ~56–61% (est.) y de Bloqueado a Piloto, si tests verdes en CI, demo y pack cerrados | P0: `DispositivoIoT.codigo` único por empresa (PR-A, esfuerzo S) | CTO (merge: Pablo) | Sí: `codigo` es `@unique` global (oráculo de existencia entre empresas). Agro y cerraduras son stubs: no se venden |

---

## 1. Servicios / oficios — 70% (estimado)

Semáforo del plan: Vendible ya (GO_LIVE §3.1, ≥60%, sin P0 abierto *conocido*). El plan advierte que, si se confirmaba B1, ese semáforo dejaba de ser cierto hasta el fix. Hoy B1 está arreglado en `e797643` y espera tu merge.

**Loop cobrable del rubro:** cotizar (presupuesto 3 niveles) → el cliente aprueba por link público → seña por Mercado Pago → caja y CxC. El tramo seña está cerrado en código (main @ `760fe1b`) pero sin tenant real que lo haya corrido.

### Mejoras (prioridad del plan)

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| 1 | Filtrar `updateTrabajo` por `empresaId`, test cruzado entre tenants (PUT/GET/DELETE y cuadrilla) y sacar `senaPagada` del DTO manual | +5 (est., Tests 2→3), **condicionado** a CI de main verde. Protege el eje Código y el semáforo. Si B1 no existía en HEAD, +0 directo y queda el test | Tests (protege Código) | S | CTO |
| 2 | Cerrar el checklist §6 en 1 tenant real de servicios (candidato: plomero/electricista de Rosario, setup presencial en las primeras 5 cuentas) y correr el loop completo con una seña real por MP | +5 (est., Onboarding 1→2) | Onboarding | M | Pablo |
| 3 | Revisión visual del loop A en claro y oscuro con datos seed: `/dashboard/oficios`, `/nuevo`, `/[id]`, `/p/trabajo/[token]` | +5 (est., Visual 1→2) | Visual | S | Marketing |
| 4 | Demo `servicios_pro` verificada en prod (smoke del golden path sobre el SHA de prod, sin 500) | +5 (est., Demo 2→3), condicionado a merge y deploy tuyos | Demo | M | CTO |
| 5 | Decidir el alcance de cuadrilla / fotos / firma / contrato: (a) dejarlos fuera de §3.1 y corregir la landing `/f/servicios`, o (b) pasarlos a piloto con alcance escrito y tests | +0 directo (el eje Pricing ya está en 3); evita que baje por overpromise | Pricing/pack (protege) | S | Producto |
| 6 | Soporte probado y handoff de 7/30 días con el tenant de la idea #2 | +5 (est., Onboarding 2→3), condicionado a la #2 | Onboarding | M | Comercial |
| 7 | Visual con datos reales del tenant piloto (anonimizados) | +5 (est., Visual 2→3), condicionado a #2 y #3 | Visual | S | Marketing |
| 8 | Liberar Ads de servicios: Pixel Helper en `/claver/apps/servicios` y creativos solo con claims del PACK | +0 directo; habilita ARPU real (hoy sin dato) | Pricing/pack (habilita trials) | S | Marketing |

Suma teórica del plan si todo cae: +30 → 100% (est., techo, no promesa). Top 3 que el plan lleva a decisión: #1, #2 y #3.

### P0 y riesgos

- **B1 (P0):** `updateTrabajo` actualizaba por `id` sin `empresaId`. Estado al 3-dic: **arreglado en `fix/p0-oficios-ferreteria-tenant` @ `e797643`**, espera PR y merge.
- **B2 (P1):** se podía setear `senaPagada` a mano; el copy de seña MP depende de MP configurado y de caja abierta. El plan pedía sacarlo del DTO en el mismo corte que B1.
- **B5 (P1):** claim vs código vs landing sin alinear. El PRD prohíbe cuadrillas/fotos/planos/contratos, pero el repo ya tiene modelos y UI de cuadrilla, fotos, firma, contrato, jornales y alquiler, y `/f/servicios` los menciona.
- Otros: ningún checklist §6 cerrado (B3); Ads en hold por Pixel Helper (B4); pantallas propias sin ver (B6); CI de main con 4 tests heredados rojos (B7; el plan lo ataba al merge de reservas, que ya está en main).
- El cobro del **saldo** por MP: el schema tiene campos, el plan no encontró endpoint `pagar-saldo` en el snapshot. No se promete.

### Preguntas abiertas (del plan, con estado de hoy)

1. ¿El snapshot era el HEAD? Había que confirmar B1. **Cerrado en la práctica:** el CTO lo confirmó y lo arregló en `e797643`.
2. Si B1 existía, ¿se bajaba el semáforo hasta el fix? Sigue valiendo hasta que el fix esté en main.
3. ¿Quién es el primer tenant real de servicios y cuándo?
4. ¿Se cobra el saldo por MP o solo la seña?
5. Cuadrilla, fotos, firma, contrato y alquiler de maquinaria: ¿vendible, piloto o escondido?
6. ¿`/f/servicios` en producción todavía habla de fotos y cuadrilla?
7. ¿Los $29.900 de Starter llevan IVA? **Cerrado el 3-dic: se publican más IVA.**
8. ARPU real de tenants pagos: el plan lo deja en Finanzas, sin dato.

---

## 2. Ferretería y corralón — 62% / 28%

Ferretería está en «Vendible ya». Corralón está «Bloqueado» (multi-depósito y preventa sin cerrar, esfuerzo L). Pack de ferretería: Starter $29.900 · Pro $49.900 (más IVA, decisión del 3-dic). ARPU est. $40–55k (Finanzas, sin tenants pagos).

El plan contrasta con el tablero («faltan unidades y presupuesto de obra»): hay una primera capa de unidades y de presupuesto, pero sin tests ni integración completa.

### Mejoras (prioridad del plan: 1 → 5 → 2 → 3 → 4 → 6 → 7)

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| 1 | Tests propios (`__tests__/ferreteria/`, corte, presupuesto, rutas) y confirmar/cerrar la fuga de `clienteId`/`productoId` ajenos en `crearPresupuestoObra` | +5 (est., Tests 1→2) → 62→67% | Tests | S | CTO |
| 2 | Unidades y conversión (m, kg, bolsa, barra, caja↔unidad) con seed real de ferretería | +4 código (est., mitad del salto Código 2→3) | Código | M | CTO + Producto (PRD de unidades) |
| 3 | Presupuesto de obra de punta a punta, con seña, PDF y link en el menú | +4 código (est., la otra mitad) y habilita demo +5 | Código (habilita Demo) | M | CTO + Producto |
| 4 | Cerrar checklist §6 en 1 tenant real de ferretería (Rosario, primeras 5 cuentas con setup gratis según Finanzas) | +5 (est., Onboarding 1→2) | Onboarding | M | Comercial + Pablo |
| 5 | Pasada visual con datos reales de `/dashboard/ventas` y `/dashboard/ferreteria`, y fix del crash de `AfipStatusBadge` | +5 (est., Visual 2→3) | Visual | S | CTO |
| 6 | Demo ferretería con obra: seed + guion de venta fraccionada y presupuesto (depende de 2 y 3). Sin «presupuesto por voz» | +5 (est., Demo 2→3) | Demo | S–M | Producto + Marketing |
| 7 | Corralón: multi-depósito + preventa mínima (depósito en venta, reserva al aceptar presupuesto, remito) y `Deposito.codigo` único por tenant | +8 código y +5 tests (est.) → 28→~41% | Código y Tests (Corralón) | L | CTO + Producto |

### P0 y riesgos

- **Posible P0 (ya arreglado en rama):** `crearPresupuestoObra` no validaba que cliente y productos fueran de la empresa. Estado al 3-dic: **arreglado en `e797643`**, espera PR y merge. El plan pedía además la carpeta de tests con el caso cross-tenant.
- «Presupuesto por voz» aparece en copy y templates **sin código**: riesgo de vender un stub. El plan pide sacarlo hasta que exista.
- `Deposito.codigo` es `@unique` global (colisión y oráculo entre tenants; el tablero lo lista como P1 #8). Reaparece en DL-1 de Distribuidora y en IoT.
- `/dashboard/ventas` no vista por crash de `AfipStatusBadge` con mocks (pantalla central de ferretería).
- No se vende «obra completa», «corte m²» ni «presupuesto por voz» hasta cumplir los criterios 2 y 3. Corralón: solo conversación de piloto con 1–2 clientes, sin precio ni Ads.

### Preguntas abiertas (del plan, con estado de hoy)

1. ¿El snapshot del 11-nov coincide con `main` hoy? ¿Salieron las landings `/ferreteria` (PR3)? El plan no lo pudo verificar.
2. ¿OK para que el CTO agregue las validaciones de tenant? **En la práctica ya están en `e797643`**; falta tu merge.
3. ¿Hay un ferretero candidato para el primer tenant con §6 cerrado? ¿Rosario, con setup presencial gratis en las primeras 5 cuentas?
4. ¿Los $29.900 / $49.900 llevan IVA? **Cerrado el 3-dic: más IVA.**
5. ¿Se acepta sacar «presupuesto por voz» del copy y de `industry-templates` hasta que exista?
6. ¿Quién valida la nota de cada eje cuando se cumpla un criterio (CEO, Producto, o el agente de rubro con evidencia)?
7. ¿Corralón sale de «Bloqueado» solo por tener un piloto escrito, o exige multi-depósito completo?

---

## 3. Bar / resto / KDS — 57% (estimado)

Semáforo: Piloto (GO_LIVE §3.2). Pack Bar piloto en borrador a $34.900/mes (Finanzas, 30-nov; ahora más IVA). `main` ya incluye `w1/bar-demo` y la pasada visual corporativa (`6ae1232`). **Sigue pendiente el seed en prod**, a tu cargo: `npx tsx scripts/seed-bar-demo.ts` (con `DATABASE_URL` de prod, sin migraciones nuevas). Sin seed, `GET /api/public/menu/bar-demo` da 404 y la carta queda en «Cargando carta…».

El segundo corte (partes iguales, reseña Google, split QR MP, cerrar todas las comandas, fotos y logo) está en curso con CTO/Producto; este plan no lo reabre ni lo usa para estimar el %.

### Mejoras (prioridad del plan)

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| 1 | Smoke en prod + veredicto GO/NO-GO de grabación TikTok (checklist DoD f3465de §8 sobre el SHA que sirve Vercel) | +5 (est., Demo 2→3) → 62% si no se mueve otro eje | Demo | S | Producto (depende del seed de Pablo) |
| 2 | Pasada visual en claro y oscuro de KDS, mozo, carta QR y mesas-qr, más arreglos chicos (targets ≥44 px, layout de tablet, title/OG de `/menu/{id}`). Sin fotos ni logo | +5 si Visual llega a 2 (57→62); +10 si llega a 3 con datos reales en prod (57→67) | Visual | S para ver y anotar; M si se corrigen tabs de 40 px, `max-w-md` y contraste | CTO (el 3 pide seed en prod) |
| 3 | Cerrar por escrito las condiciones del Pack Bar: IVA, imputación de los ~$5k de KDS/QR, setup de las primeras 5 vs. la 6ª, y que la tablet la pone el bar | +0 solo; habilita la #4. El IVA ya está decidido (más IVA); el resto sigue abierto | Pricing (insumo) | S | Pablo |
| 4 | Pack vendible honesto: pitch de 30 s + landing o guion que prometa solo lo que anda hoy, más un ARPU estimado de Finanzas | +5 (est., Pricing 2→3) → 62% | Pricing | S | Comercial (depende de #3; Finanzas para el ARPU, hoy «sin dato») |
| 5 | Cerrar el checklist de onboarding en 1 bar piloto (primeras cuentas Rosario, alcance escrito de §3.2) | +5 (est., Onboarding 1→2) → 62% | Onboarding | M | Comercial (después del GO de grabación y de un bar dispuesto) |
| 6 | Bajar el SKU `reputacion-google` a «próximamente» (está disponible, 95%, $12.500/mes, sin código) | +0; evita vender un stub (el tablero lo trata como P1) | Higiene de catálogo | S | CTO |
| 7 | Rate limit compartido (Redis) y token firmado por mesa **antes** de prender `menu_qr_pedidos` en un cliente real | +0 (Código ya está en 2; el 3 pide también el segundo corte). Es un pre-requisito de seguridad, no un salto de puntaje | Código (deuda) | M | CTO |

### P0 y riesgos

- **P0 de proceso:** seed en prod (Pablo). Sin eso no hay demo verificada ni GO de grabación.
- El P0 de PIN en `/api/hospitalidad/reservas` ya está en main (`6ae1232` / merge `96370a1`). No bloquea el rubro bar. **Faltan las pruebas negativas en prod** del DoD §8.5 (PATCH mesas/KDS cross-tenant → 404). Cualquier hallazgo cross-tenant frena venta y demo.
- No vender stubs: `reputacion-google` figura disponible sin código. Delivery, Cartelera, Retención y Cerraduras deben seguir fuera del sidebar del tenant demo; el command palette y la URL directa todavía llegan.
- Carta pública abierta durante la toma: un tercero puede meter pedidos al KDS si la landing linkea la carta viva.
- «Facturar Comanda» del salón no es el camino de la demo; se cobra por POS modo Mesa + ticket. El cobro partido sin `mesaId` puede duplicar si se recarga el POS. Tocar la venta del POS exige tu OK; no está en las ideas de esta semana.
- La flag `menu_qr_pedidos` nace apagada; prenderla en un cliente real sin la idea #7 es un riesgo aceptado solo para la demo.

### Preguntas abiertas

El plan de Bar no trae una lista numerada de preguntas. Deja pendiente, además del seed:

- Cerrar por escrito lo que queda del Pack Bar: de dónde salen los ~$5k de KDS/QR, setup de las primeras 5 cuentas de Rosario vs. la 6ª ($50.000 o 3 cuotas) y que la tablet la pone el bar. (El IVA ya está cerrado.)
- ARPU real de un bar pago: sin dato (solo proyección de Finanzas del 30-nov).
- Si Verify (GitHub Actions) corrió en `6ae1232` y con qué resultado. Solo consta el deploy de Vercel.
- Title/OG completos de la carta nueva, y pantallas KDS/mozo en claro/oscuro con sesión: no verificados.

---

## 4. Gimnasio / cuotas — 52% (estimado)

Semáforo: Piloto (está en GO_LIVE §3.1, pero tiene menos de 60% y tests / visual / onboarding sin evidencia suficiente). Se vende con alcance escrito: socios, planes, morosos y cobro **manual**. Fuera de promesa: torniquete, débito CBU, app del socio. Portal socio = P2.

Hallazgo central del plan: **el botón Cobrar no pega al backend** (espera 600 ms, toast y muta el estado en memoria). Al recargar, el socio vuelve a aparecer moroso. No hay movimiento de caja. Precio de lista inconsistente: $19.900 (sub-saas / tablero) vs $10.000 (`niche-apps-catalog.ts`). El SKU figura `listoPct: 78` y `disponible`, desalinea con el 52%.

### Mejoras (prioridad del plan)

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| 1 | Loop cobrable: persistir el cobro manual de la cuota (API + caja + UI que deje de simular). Sin factura AFIP ni Mercado Pago en este corte, salvo que ya esté cableado y sea seguro reutilizarlo | +8 (est.) si Código pasa de 2 a 3. Hasta +13 si además Tests pasa de 1 a 2 | Código (y Tests, si van juntos) | M | CTO |
| 2 | Aislar tenant en alta de membresía y en el service (`planId`/`clienteId` de la misma empresa; renovar/suspender/cancelar no operan un id ajeno) + test de no-fuga | +0 si no hay fuga (higiene). Si hay fuga, cerrarla es condición para vender, no un plus | Código (aislamiento) | S | CTO |
| 3 | Tests propios del flujo gym (GET/POST/PATCH, vencidas, cobro, seed). Completa o refuerza la subida de Tests de la #1 | +5 (est., Tests 1→2) o queda absorbido en el +13 de la #1. Llegar a 3 exige CI de main verde | Tests | S–M | CTO |
| 4 | Pasada visual de `/dashboard/membresias` en claro y oscuro, con datos del seed. Sin reabrir el rediseño global | +5 (est., Visual 1→2). Visual 3 pide datos reales en prod: no está al alcance de una pasada | Visual | S | CTO (verificar) |
| 5 | Alinear catálogo y copy con el PRD: bajar o contextualizar `listoPct: 78`; unificar precio; sacar promesas de control de acceso, débitos fallidos, clases con cupo y retención automática | +0 a +5 (est.). Pricing ya está en 2; sube a 3 solo si hay un solo precio y guion o landing verificada. El valor real es no vender de más | Pricing/pack (honestidad) | S | Producto (copy) + Comercial (precio de lista único) |
| 6 | Demo y landing honestas: confirmar `/demo/gimnasio` + seed; chequear si existe `/gimnasio` (PR3); guion de ~3 minutos con cobro persistido y aviso `wa.me` (sin Twilio). No reescribir landings | +5 (est.) si Demo pasa de 2 a 3, solo si queda verificada en prod. Si no se verifica prod, se queda en 2 | Demo | S (verificar) / M (si falta la landing y Producto pide solo el hueco PR3) | Marketing + CTO (si hay que completar la ruta) |
| 7 | Un piloto con checklist §6 y planilla win/loss con campo «¿pidió molinete?» | +5 (est., Onboarding 1→2) | Onboarding | M | Comercial (piloto y medición). Producto: alcance escrito sin molinete/CBU/app |
| 8 | Mostrador «¿está al día?» con búsqueda en servidor (nombre, teléfono o DNI si existe). No es molinete ni QR mágico | +0 a +3 (est.; pulido de demo, no un eje entero). Solo después de #1 y #2 | Pulido de demo | S–M | CTO + Producto (copy honesto: no decir «control de acceso») |

No priorizar en este ciclo (el plan lo dice): app del socio, débito CBU, molinete, clases con cupo, retención automática, Twilio/Cobrá como motor de cobro.

Top 3 que el plan lleva a decisión: autorizar el loop de cuotas (#1 + #2 en el mismo PR); alinear precio y `listoPct` ya (#5); un piloto escrito + medir molinete (#7), en paralelo.

### P0 y riesgos

- **Riesgo de aislamiento (no confirmado):** `POST /api/membresias` busca el plan por `id` sin filtrar `empresaId` y el plan no vio chequeo de que el `clienteId` sea de la misma empresa. GET y PATCH sí filtran. Hay que confirmarlo con un test.
- Catálogo `listoPct: 78` y `disponible` con cobro simulado: riesgo de vender un SKU más listo de lo que está.
- El copy de onboarding promete control de acceso, clases con cupo, retención automática y alertas de débitos fallidos / baja asistencia: eso no está en el alcance PRD ni en el schema (según el plan).

### Preguntas abiertas (del plan, con estado de hoy)

1. ¿El $19.900 de Claver Cuota es con IVA incluido? **Cerrado el 3-dic: más IVA.**
2. ¿Cuál es el precio de lista canónico: $19.900 o $10.000?
3. ¿Hay que bajar `listoPct` / el estado del SKU hasta que el cobro persista, o alcanza con acotar el copy?
4. ¿El POST de membresías fuga entre tenants en runtime, o otra capa lo cubre y el snapshot engaña?
5. ¿La landing `/gimnasio` (PR3) está en main/prod? En el snapshot del plan no estaba.
6. ¿Ya hay algún tenant gym con checklist §6, o el primero está por armarse?
7. ¿El cobro manual del primer loop debe pegar solo a caja, o también emitir factura AFIP / QR de Mercado Pago en el mismo corte? El plan recomienda caja + estado esta semana; AFIP/MP en un segundo corte.
8. ¿`w1/ui-corporativo` se commitea antes de revisar visualmente membresías, o la pasada se hace sobre el estado actual? El plan de Bar, de la misma fecha, ya da `w1/ui-corporativo` mergeado en `main` @ `6ae1232`. El de Gimnasio no lo verificó.

---

## 5. Veterinaria y consultorio — 47% (estimado)

Semáforo: Piloto (GO_LIVE §3.2: se puede mostrar y piloto con contrato de alcance acotado; no vender como vertical cerrado). El tablero tiene **una sola fila** para vet y consultorio. Research desaconseja Meta de volumen; este plan no pide pauta masiva.

Fuera de alcance declarado: portal del tutor, laboratorio, obras sociales, nomenclador, HIS vet, Vet Voice (`planned`).

### Mejoras (prioridad del plan)

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| 1 | Cerrar el P0 de `PATCH /api/historia-clinica/[id]` (Zod `.strict()` con lista blanca) y tests de aislamiento del rubro | +5 (est., Tests 1→2) → 52%. El nivel 3 sigue bloqueado por CI roto | Tests | S | CTO (merge: Pablo) |
| 2 | Pasada visual de `/dashboard/veterinaria`, `/dashboard/historia-clinica` y `/dashboard/agenda` en claro y oscuro con el seed | +5 (est., Visual 1→2) → 57%. No cuenta como nivel 3 | Visual | S | CTO (el plan la pone en paralelo a la #1, no toca código de producto) |
| 3 | Loop cobrable vet: consulta → cobro en mostrador (botón «Cobrar» que abre el POS con honorario + insumos). Borrar `cerrar-consulta.ts.bak` | +4 parcial (est.; mitad de un punto de Código). **No se acredita hasta cerrar la #4.** Con la #4: Código 2→3 = +8,3 | Código (parcial) | M | CTO (PRD de la sesión: Producto) |
| 4 | Loop cobrable consultorio: turno completado → cobro/factura simple (`Turno` + `Servicio` + POS; sin obras sociales) | +4 parcial (est.); con la #3 suman +8,3 → 65%. Requiere antes revisar las rutas de agenda contra el HEAD | Código (parcial) | M | CTO |
| 5 | Pack escrito Vet y Consultorio: alcance sí/no, precio, IVA, setup, guion de 3 minutos | +5 (est., Pricing 1→2) → 70%. **No publicar hasta que #3 y #4 estén hechas** | Pricing | S | Comercial (PRD del alcance: Producto; IVA: ya decidido más IVA) |
| 6 | Demo verificada en prod (golden path vet y consultorio, smoke §6.5 de 30 min) | +5 (est., Demo 2→3) → 75%. Requiere #1 mergeada y seed en prod | Demo | S | Producto (DoD) + CTO (deploy); merge: Pablo |
| 7 | Primer tenant piloto real (vet o consultorio) con checklist §6 cerrado | +5 (est., Onboarding 1→2) → 80% | Onboarding | M | Pablo (cliente) + Comercial |
| 8 | Alinear copy y catálogo con el código («cobrá en un flujo», «WhatsApp automático», `reputacion-google` para vet) | 0 en la escala; quita sobre-promesas | Honestidad de catálogo | S | Producto (copy) + CTO (catálogo; proceso #5 del tablero) |

Recorrido de escala que calcula el plan: 47 → 52 (#1) → 57 (#2) → 65 (#3+#4) → 70 (#5) → 75 (#6) → 80 (#7).

### P0 y riesgos

- **P0 (lectura de código, no reproducido; ya arreglado en rama):** `PATCH /api/historia-clinica/[id]` pasaba el body crudo a `prisma.paciente.update`. Podía mover un paciente a un cliente de otra empresa. El CTO confirmó la parte de `clienteId` y lo cerró con lista blanca Zod strict en `e797643`. El plan también temía reasignar consultas ajenas; el CTO dijo que leer consultas de otra empresa no era posible. Espera PR y merge.
- **P1:** `Paciente.chip` es `@unique` global (mismo patrón del proceso #8). `Paciente` y `Consulta` no tienen `empresaId` propio; el aislamiento depende de las rutas. Agenda sin auditar en el snapshot: `obtenerTurno` / `actualizarTurno` / `cancelarTurno` operan por `id` sin `empresaId` (pendiente de revisar contra el HEAD).
- **P2:** alta de paciente sin Zod: un `nombre` ausente daba 500 en vez de 400 (según el snapshot del plan).
- Sobre-promesas: «recetá y cobrá en un flujo» (no hay cobro desde la ficha); «WhatsApp automático» de vacuna (hoy es `wa.me` manual); `reputacion-google` listado para vet.

### Preguntas abiertas (del plan, con estado de hoy)

1. ¿Separamos vet y consultorio en dos filas del tablero?
2. ¿Cobramos el IVA aparte? **Cerrado el 3-dic: más IVA.**
3. Consultorio humano: `Paciente` tiene `especie`, `raza` y `chip`. ¿Vendemos consultorio solo para turnos + cobro (sin HC clínica) hasta definir el modelo y la política de datos de salud?
4. ¿Hay algún cliente vet o consultorio real o interesado para la #7?
5. ¿Autorizás ejecutar el test de reproducción del P0 contra una base de pruebas? El plan lo dejó como no reproducido; el CTO después lo confirmó en parte y lo arregló en la rama.
6. Costo de WhatsApp por tenant (Twilio): sin dato; condiciona cualquier recordatorio automático.
7. ¿El P0 ya está en prod? **No:** está en `e797643`, no en main, hasta tu merge.

---

## 6. Taller mecánico — 38% (estimado)

Semáforo: Piloto (GO_LIVE §3.2). El plan v1.1 ya incorpora tus decisiones del 3-dic.

**Loop cobrable confirmado (Taller Simple v1):** presupuesto → aprobación por WhatsApp (`wa.me` manual, sin Twilio) → OT → aviso de auto listo → cobro. Sale sobre `OrdenServicio`, **sin esperar OT Field**.

Esta semana, según el plan: no arrancar trabajo nuevo de rubro hasta el cierre de G1 (ya en el CTO, rama `fix/p0-tenant-lote2`). En cuanto esté, el corte de producto es el loop (ideas 2 y 3).

### Mejoras (prioridad del plan)

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| 1 | Cerrar scope por tenant en `OTService.crearOrden` (validar `productoId`/`clienteId` por `empresaId`) + test de aislamiento | Habilitante: evita Bloqueado; hasta +5 pp en Tests si el test queda en suite verde | Tests (habilitante) | S | CTO (asignado). Merge: Pablo |
| 2 | Presupuesto + aprobación por WhatsApp v1 (`wa.me` manual): estados PRESUPUESTADO/APROBADO/RECHAZADO, editar ítems, link con token, **stock al aprobar** (no al crear) | +8 pp (est., Código 2→3, junto con la #3, si anda en el alcance prometido) | Código | M | CTO (motor) + Producto (criterios y copy). Depende de #1 cerrada. Sin Twilio |
| 3 | Botón «Facturar / Cobrar» en `/dashboard/taller` usando `/api/ot/[id]/facturar`; saldo a CxC si queda deuda | +8 pp de Código 1→2 (est.), con G1 cerrado y el módulo verificado en main. El salto 2→3 pide además la #2 | Código | S | CTO (depende de #1) |
| 4 | Unificar superficie y demo: `goldenPath` del pack → `/dashboard/taller`; seed con `vertical` y estados válidos; decidir el destino de `/dashboard/nicho/taller` | +5 pp (est., Demo 2→3, **solo si se verifica en prod**) | Demo | S | Producto (define) + CTO (implementa). Deploy y seed en prod: Pablo |
| 5 | Tests propios del loop (patente, presupuesto, aprobación, stock al aprobar, facturar idempotente, auth/tenant) | +5 pp (est., Tests 1→2). El test de G1 puede adelantar parte | Tests | M | CTO |
| 6 | Pack y precio «Claver Taller Simple» en la tabla única, más IVA, rango ferretería; alcance escrito; guion de demo | +5 pp (est., Pack 1→2; →3 con landing/guion) | Pricing | S | Comercial + Finanzas (cierran el número). El rubro solo propuso. Pablo decide |
| 7 | Pasada visual de `/dashboard/taller` en claro/oscuro con el seed | +5 pp (est., Visual 1→2) | Visual | S | CTO (UI) / Producto (criterio). Depende de #4 |
| 8 | Checklist §6 en 1 taller real | +5 pp (est., Onboarding 1→2) | Onboarding | M | Comercial + Pablo (cierre). **Prospección trae el taller** (pedido de 10 en Rosario). Además hace falta el loop demoable (H2) |

Propuesta de precio (no cerrada): Starter **$29.900 + IVA / mes**; si pide más de 3 usuarios, Pro **$49.900 + IVA / mes**. No usar el `precioRef` $4.990 ni los $45.000 «próximamente» de `pool-ferreteria`. La propuesta está al final de `/workspace/claver-comercial/PRECIOS_DECISION.md`.

Al pasar el 60% sin P0 abierto, el plan propone mover Taller a GO_LIVE §3.1. No es automático.

### P0 y riesgos

- **G1 (P0, en curso):** `OTService.crearOrden` descuenta stock y no valida que cliente/producto sean de la empresa. Estado al 3-dic: **en curso en `fix/p0-tenant-lote2`**. Pendiente de fix, test y merge.
- Otras gaps abiertas: sin tests del flujo (G2); dos superficies desconectadas (G3); seed sin `metadata.vertical` (G4); stock al crear en vez de al aprobar (G5, lo absorbe la #2); sin presupuesto/aprobación (G6); sin botón Facturar en la UI (G7); pack sin precio de lista (G8, propuesta cargada); `reputacion-google` listado para taller sin código (G11).
- Anti-scope de v1: sin motor OT Field, sin taller industrial/MRP, sin seguros, sin Ads de volumen, sin Twilio, no reutilizar `Vehiculo` de logística (`@unique` global), no prometer `reputacion-google` ni AFIP real hasta certificado del cliente y checklist §6.

### Preguntas abiertas (las que siguen después de tus decisiones D1–D6)

1. Comercial / Finanzas: ¿confirman «Claver Taller Simple» a Starter $29.900 + IVA (y Pro $49.900 + IVA si hay más de 3 usuarios)?
2. Prospección / Pablo: cuando haya candidatos de los 10 talleres de Rosario, ¿quién avisa a Comercial y al rubro para arrancar el checklist §6?
3. ¿En qué rama quedó el fix de G1 y cuándo se mergea? **Parcialmente cerrado:** está en curso en `fix/p0-tenant-lote2`. El merge sigue siendo tuyo, cuando Release abra el PR.

---

## 7. Distribuidora / WMS light y Logística enterprise — 37% / 23% (estimados)

Distribuidora es Piloto (§3.2): piezas existen, pack no cerrado. Aunque el % suba, el semáforo sigue en Piloto hasta que Producto lo mueva de sección y no quede P0 abierto. Logística enterprise está Bloqueado (SKU vendible sin código y stubs); no está en GO_LIVE_PRD.

El plan no re-propone tres arreglos que ya pedía el tablero: recortar `logistics.fleet_enterprise` y `ops.gps`, rotular carriers como estimados, y armar el SKU de WMS light. Esos tres **siguen necesitando tu decisión**.

### Mejoras (prioridad del plan)

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| §4.A (tablero) | Recortar `logistics.fleet_enterprise` ($480.000/mes, 90% listo, disponible) y `ops.gps` ($12.000/mes, disponible) a «próximamente» | Cierra el P0 comercial de plata grande. Logística enterprise deja de tener un SKU vendido sin código. El % puede seguir en ~23%; eso está bien. No construir GPS en este loop | Pricing (honestidad, enterprise) | S | CTO + Comercial, con tu OK |
| §4.B (tablero) | Marcar carriers (Andreani, OCA, Correo) como estimados en la UI cuando caen a sandbox | Casi no mueve %. Evita una demo mentirosa | Honestidad (Código ya descontado) | S | CTO |
| §4.C (tablero) | Armar el SKU de WMS light, solo con lo que anda (ASN, FEFO, picking, olas, HU, conteo, RF, remitos, envíos, rutas, POD). Fuera: GPS, Mercado Envíos, COT/CPE reales, series de SKU si Producto no las cerró | +5 pp (est., Pricing 1→2) en Distribuidora → ~42%, si el SKU es comprable y no promete stubs | Pricing | M (el tablero lo junta con unique y carriers) | Producto (PRD) + Comercial (precio) + CTO (alta en catálogo) |
| DL-1 | Unique compuesto `@@unique([empresaId, campo])` en los 6 maestros confirmados: `Deposito.codigo`, `Envio.numero`, `HojaRuta.numero`, `ListaPicking.numero`, `Vehiculo.patente`, `DispositivoIoT.codigo`. Test de dos tenants y plan de colisiones. **Idea #1 de la semana** | No mueve un eje por sí solo (Código ya está en 2), pero **sin esto no se puede vender el piloto en serio**. Cierra la fuga / oráculo cross-tenant | Código (higiene / P0) | M | CTO (PR/merge: Pablo). Toca schema: espera tu OK |
| DL-2 | Tests del flujo cobrable: remito + hoja de ruta o POD, y un camino WMS (ASN o pick) además de FEFO | +5 pp (est., Tests 1→2) → ~42% | Tests | M | CTO |
| DL-3 | Seed / demo recorrible: pedido del vendedor → picking → remito, sin armado manual | +5 pp (est., Demo 1→2) | Demo | M | Producto (guion) + CTO (seed) |
| DL-4 | Completar unique por tenant en el resto de documentos operativos y sumar unique a `Remito` (hoy puede repetir número dentro de la misma empresa) | Misma clase de fuga, más ancha. No mueve % por sí solo | Código (higiene) | M | CTO (después de DL-1). Alcance y PR: Pablo |
| DL-5 | Precisar qué significa «faltan series» en el tablero: numeración de remitos (se solapa con DL-4) o serie de SKU (L, no venderlo antes) | Si es remitos, no suma % extra. Si es SKU, es un hueco de alcance | Alcance | S la decisión; L si se construye serie de SKU | Producto (alcance) / CTO (si hay que codear). No construir serie de SKU esta semana |
| DL-6 | Sacar COT ARBA y Carta de Porte del copy, la demo, Cloud y features «activadas» hasta que dejen de ser simulación. No construir el conector real en este loop | Evita vender un stub. No hay +% limpio | Honestidad | S | Producto (copy) + CTO (ocultar o marcar stub) |
| DL-7 | Checklist de onboarding del piloto (alcance escrito; fuera: GPS, CPE, COT real, Mercado Envíos) y pase visual en claro/oscuro del golden path | Onboarding 0→1: +5 pp (est.). Visual 1→2: +5 pp (est.) si alguien las ve y deja registro | Onboarding y Visual | M | Producto (checklist) + Comercial (pack, si §4 está hecho) + quien haga la pasada visual |
| DL-8 | Alinear COMERCIAL.md con el catálogo: el ruteador de entregas está `planned` en código y listado a $19.900 como vendible | Evita otra promesa sin código. No mueve el % de Distribuidora | Honestidad | S | Comercial + Producto |

Las 3 próximas acciones que el plan te pide, en este orden: (1) aprobar el recorte de catálogo §4.A esta semana; (2) aprobar DL-1 como único loop de código de la semana; (3) en paralelo, sin esperar el merge de DL-1, los S de honestidad (§4.B, §4.C, DL-6, DL-8).

### P0 y riesgos

- **P0 comercial:** SKU fleet $480.000 y GPS $12.000 en `disponible`, sin GPS real y con Carta de Porte / COT simulados (el COT fabrica un número al azar que parece respuesta SOAP aprobada).
- **P0/fuga de unique globales:** confirmados los 6 del tablero. El schema está a medio camino (modelos WMS nuevos ya usan unique por tenant).
- `Remito` sin unique de número (ni global ni por tenant).
- Construir GPS o Carta de Porte real es L y **queda fuera de la semana**.

### Preguntas abiertas

El plan no trae una lista numerada. Deja pendiente de tu decisión / de Producto:

- ¿Aprobás el recorte de `logistics.fleet_enterprise` y `ops.gps` esta semana?
- ¿Aprobás DL-1 (migración de unique compuestos) como único loop de código de la semana?
- ¿«Series» es numeración de remitos o serie de mercadería / SKU (fuera de alcance del piloto)?
- ARPU, win-rate o un piloto pago de distribuidora: sin cifra real en las fuentes del plan.
- HEAD de main vs. snapshot del 11-nov: no verificado.

---

## 8. Hotel / reservas y cerraduras — 28% (estimado)

Semáforo: Bloqueado. GO_LIVE: no listado. No existe pack, precio, SKU ni demo del rubro. Cerraduras: proveedor Mock (PIN fijo «123456»); la rama «TTLock» también es simulada. **No se vende como real.**

**Loop mínimo vendible que propone el plan (sin cerradura):** reserva directa con seña cobrada por Mercado Pago (reutiliza el patrón de Servicios @ `760fe1b`) → impacta caja y `saldoPendiente` → check-in/out → saldo cobrado en caja. Alcance honesto: grilla, superposición de fechas, seña MP, check-in/out, saldo. Sin llaves digitales, sin channel manager, sin factura automática de la estadía (a confirmar qué hay).

**Condición de piso del plan:** no se publica nada ni se hace demo hasta que el P0 esté mergeado y en prod. El merge ya ocurrió (`main` @ `6ae1232`); falta el smoke en prod y el resto de ejes.

### Mejoras (prioridad del plan)

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| 1 | PR + merge de `fix/p0-reservas-tenant` | Alto: cierra la fuga y, en su momento, arreglaba `npm ci`. **Ya está en main `6ae1232`.** Por sí solo no cambia el 28% | Código (cierra P0) | S | Pablo (merge). Hecho |
| 2 | Verificar en prod que el endpoint ya no entrega el PIN de otra empresa (smoke con 2 tenants) | Alto: confirma el cierre del P0 | — (verificación) | S | CTO (después del deploy) |
| 3 | Tests: superposición (409), check-in/out, aislamiento tenant de `/api/hoteleria/*` | Medio: sube el eje Tests y evita regresión. El plan estima que Tests 2→3 entra en la cuenta hacia 43% | Tests | S | CTO |
| 4 | Seña por Mercado Pago en la reserva (patrón de Servicios) | Alto: es el primer lazo de plata del rubro | Código | M | CTO (credenciales MP por tenant: a confirmar) |
| 5 | Registro de cobro de saldo en check-out (caja) | Alto: cierra el loop de plata | Código | S–M | CTO (depende de la seña MP) |
| 6 | Control de rol + errores genéricos en `/api/hoteleria/llaves`; quitar `console.log` del PIN | Medio: higiene P2 del DoD, antes de cerraduras reales | Seguridad (P2) | S | CTO |
| 7 | Ocultar «Cerraduras/Llaves» en UI y copy cuando el proveedor es Mock | Alto: evita vender un stub | Honestidad | S | CTO + Producto. Pide tu aprobación |
| 8 | Seed demo de hotel (habitaciones, tarifas, reservas del mes) | Medio: habilita demo y revisión visual. Demo 1→2 entra en la cuenta hacia 43% | Demo | M | CTO |
| 9 | PRD de alcance Hotel + checklist §6 + ¿pasar a §3.2? | Alto: sin esto no se puede vender | Onboarding / PRD | S–M | Producto. Pide tu aprobación |
| 10 | Pack y precio de Hotel (con ARPU a investigar) | Alto: el eje pricing está en 0. Pricing 0→2 llevaría a 53% (est.) | Pricing | M | Comercial (hace falta dato de mercado; Research no tenía documento de hotel en el box) |
| 11 | Research de mercado: hoteles chicos / hostels / cabañas AR | Medio: hoy no hay ARPU ni ICP | Pricing (insumo) | M | Research Rubros (a pedir vía CEO). El plan **no lo pudo verificar** |
| 12 | Demo en video corto «reserva + seña» | Medio: sin demo no hay tráfico | Demo | M | Marketing (seed + P0 en prod + tu aprobación) |
| 13 | Revisión visual claro/oscuro de hotelería y reservas | Bajo-medio: eje visual 15% | Visual | S | CTO (depende del seed) |
| 14 | Channel manager (Booking/Airbnb/iCal) | Alto a mediano plazo, hoy sin evidencia de demanda | — | L | CTO. El plan dice no priorizar |
| 15 | Cerraduras reales (TTLock/Tuya) | Medio: diferencial, alto riesgo y costo | — | L | CTO. **Fuera de alcance** hasta aprobación; no vender |
| 16 | Facturación AFIP de la estadía (`facturaId`) | Medio: obligación del cliente | — | M–L | CTO. A confirmar qué existe; depende del smoke AFIP real del POS |

Cuentas del plan (estimación, a confirmar): merge + CI verde + Tests 3 + Demo 2 + Visual 2 → 43%; si además Pricing 0→2 → 53%.

### P0 y riesgos

- **P0 PIN de otra empresa:** fix hecho; **ya está en main `6ae1232`**. El plan, escrito antes, lo daba esperando PR/merge y citaba que Producto decía que la fuga ya estaba en prod. Sigue pendiente el smoke en prod.
- Cerraduras Mock: no vender. Deuda P2: `/api/hoteleria/llaves` sin control de rol; `catch` devuelve `error.message` con 500; `console.log` del PIN.
- Sin pack, precio, demo ni checklist §6. Al estar <35%, aunque el P0 esté cerrado el semáforo seguiría Bloqueado hasta que suban otros ejes.

### Preguntas abiertas (del plan, con estado de hoy)

1. ¿El fix ya tiene PR / estado de `origin/main`? **Cerrado:** está en `main` @ `6ae1232`.
2. ¿La fuga está efectivamente en prod? ¿Hay clientes hoteleros reales usando esas rutas?
3. Diferencia entre `/api/hospitalidad/reservas` y `/api/hoteleria/reservas`: ¿se puede deprecar la primera?
4. ¿Hay algún tenant real o piloto de hotel? ¿Quién lo pidió? Sin dato en el plan.
5. ARPU, precio de lista, ICP (hostel, cabaña, hotel boutique) y competidores: no hay fuente en el box.
6. ¿Qué hace el mapeo `hoteleria → bar_restaurant` en el onboarding? Sin verificar.
7. Estado real de `facturaId` / facturación de estadía y de la caja para el saldo.
8. ¿Mercado Pago por tenant está disponible para hoteles (patrón de Servicios) o requiere trabajo extra?
9. Los 4 tests rojos de main: ¿afectan algo de hotel? (Según el CTO, ya fallaban y no son de reservas.)
10. Si Hotel va a §3.2 (piloto): ¿qué ventana sin incidentes exige §10 (14 días) y con qué tenant?
11. Además, el plan pide tu OK para: declarar el alcance sin cerraduras; sacar «cerraduras / llaves digitales» de todo copy comercial; pasar Hotel de «no listado» a §3.2 una vez cerrado el P0 (el P0 ya está en main); cualquier precio/pack; y si priorizás Hotel frente a Bar / Ferretería / Servicios.

Los esfuerzos S/M/L del plan son estimaciones del agente, sin contrastar con el CTO.

---

## 9. IoT / sensores de frío — ~23% (estimado)

Semáforo: Bloqueado (menos de 35% y sin PRD). El 23% lo calculó el plan; el tablero no imprime el número. Agro y cerraduras están en 5% (est.), Bloqueado, como stubs: no se venden.

**Loop cobrable que propone el plan:** «Tu heladera/cámara se calienta → te llega aviso al mail o WhatsApp → se abre una OT de service, y queda registro». Ingest **solo por HTTP POST** (nada de MQTT, Modbus, LoRa, drones ni NDVI). El SKU `ops.iot_kit` ($25.000/mes) está `planned` y no se puede comprar: eso es honesto. Liberarlo (PR-D) es decisión tuya, recién después del smoke con un sensor real.

Hallazgo que precisa el tablero: los umbrales **nunca disparan por API**, porque `POST /api/iot/lecturas` no llama a `registrarLectura`. Hoy una heladera a 15 °C no genera alerta por ningún camino de código.

### Mejoras (prioridad del plan)

El plan arma un camino crítico de 11 pasos y una tabla de 19 ideas. Acá van en el orden de trabajo (PRs A→D), y después las ideas que no están en ese camino.

| # | Qué | Por qué sube el % | Eje | Tamaño | Quién |
|---|---|---|---|---|---|
| 1 (PR-A) | `DispositivoIoT.codigo` único por empresa (cierra el oráculo cross-tenant) | Alto: P0 de aislamiento. No está desagregado en pp; es el paso 1 del loop. Destraba el ítem 284 del tablero | Código (P0) | S | CTO |
| 2–5 + tests (PR-B) | Token por dispositivo (hash, se muestra una vez); ingest público `POST /api/public/iot/ingest` (el `empresaId` sale del token, nunca del body); unificar escritura en `registrarLectura`; umbral con histéresis y dedupe; tests del flujo | Alto: habilita el loop (hoy no hay ingest ni alertas reales). En la proyección del plan, ingest+umbral+alerta+OT con tests mueve Código a 2 (+8,3), Tests a 2 (+5) | Código y Tests | S (token y unificar) + M (ingest, umbral, tests) | CTO |
| 6–9 (PR-C) | Alerta de desconexión (cron); notificación email y/o WhatsApp; alerta → OT correctiva única por dispositivo; UI mínima (generar token, snippet, «última lectura», «Ver OT», preset heladera). Limitar el selector de protocolo a `http` | Alto: cierra aviso + OT. En la proyección, con demo y pack se mira ~56%; con visual, ~61% | Código, Demo (si hay seed), Visual (parcial) | S (desconexión) + S–M (aviso) + M (OT y UI) | CTO (+ Producto define el canal de aviso y el copy) |
| 10 | Seed demo «Carnicería con 2 heladeras» (va con los tests en la tabla de ideas) | Alto: sube Tests y Demo en el tablero | Tests y Demo | M | CTO |
| 11 (PR-D) | Liberar SKU `ops.iot_kit` (sacarlo de planned), recién con 1–10 y smoke en 1 tenant | Alto: Pricing 0→2 entra en la proyección (+10 junto con pack). **Lo decidís vos, no el bot** | Pricing | S | Pablo (decisión) + CTO (catálogo) |
| 12 | PRD del pack «Cadena de frío» y entrada a GO_LIVE §3.2 como piloto | Alto | Pricing / PRD | S | Producto |
| 13 | Pack, precio y ARPU del kit: ¿$25.000 solo, add-on del POS/carnicería, hardware aparte? | Alto. ARPU: sin dato | Pricing | S | Comercial |
| 16 | Índices de lecturas y retención/purga (el plan lo pone como parte del paso 5) | Medio | Código (performance) | S | CTO |
| 17 | Sacar Agro y cerraduras del discurso comercial hasta tener código | Medio (riesgo de vender stub). Ya pedido en el tablero; **falta ejecutar en docs** | Honestidad | S | Pablo + Comercial |
| 14 | Reporte de temperaturas exportable (PDF/CSV) para auditoría | Medio. Requisito regulatorio: **sin dato**. El plan dice no priorizar | — | M | Producto → CTO |
| 15 | Resumen diario por mail (máx/mín de ayer) | Medio (retención) | — | S | CTO |
| 18 | Tira de bar: IoT para heladera de bebidas en Pack Bar | Bajo ahora. Esperar al loop 1 | — | S | Pablo prioriza |
| 19 | Ingest tolerante: aceptar GET con query para firmware ultra simple | Medio. Menos seguro (token en URL); decidir con prueba en sensor real | — | S | CTO |

Proyección del plan con la escala del CEO: IoT de ~23% a ~56–61% y de Bloqueado a Piloto, si tests verdes en CI, demo y pack cerrados. Es proyección, no promesa.

Clientes objetivo que plantea el plan (sin fuente cuantitativa de pérdida por corte de frío): carnicerías, farmacias, vets y bares, como **add-on** a clientes de POS, no solo, hasta tener 1 caso. Hardware a cargo del cliente o compra barata; costo y modelos exactos: sin dato. No prometer marcas hasta probar un equipo físico.

### P0 y riesgos

- **P0:** `DispositivoIoT.codigo` `@unique` global: una empresa puede descubrir códigos de otra y no puede reutilizar el suyo. Coincide con DL-1 de Distribuidora (es uno de los 6 maestros).
- Umbrales muertos en la API; sin ingest con device token; sin alerta de desconexión; sin dedupe (spam de alertas si se enciende el ingest tal cual); playbook crea `TareaPendiente`, no OT; rate limit in-memory en serverless, a verificar antes de un endpoint público.
- Agro IoT es stub puro en memoria, sin ruta ni UI. COMERCIAL.md promete telemetría de humedad, IoT y NDVI: promesa sin código. Cerraduras simuladas: ya mandadas a sacar del discurso.
- CI de main roto según tablero (no verificado por el plan). Relevamiento sobre snapshot del 30-nov, no de main. Hardware real sin probar.

### Preguntas abiertas (las que el plan te pide)

1. ¿Priorizás IoT de cadena de frío por delante de lo que ya está en cola? El tablero dice que tu prioridad comercial del 6-sep sigue siendo ferretería y servicios en paralelo.
2. ¿Confirmás el ICP inicial (carnicería vs farmacia/vet)?
3. ¿Aprobás que Agro y cerraduras salgan del discurso comercial?
4. ¿Canal de aviso inicial: email ahora, WhatsApp después?
5. Precio/pack: ¿$25.000 solo o add-on? ¿Hardware a cargo del cliente o reventa? (Comercial; ARPU sin dato.)
6. Liberar el SKU solo después del smoke con sensor real.

---

## Decisiones que necesitan a Pablo

Junté acá lo que sigue abierto. No repito las que ya cerraste el 3-dic (precios más IVA; Taller Simple v1 sin OT Field y con `wa.me` manual; el pedido de 10 talleres de Rosario a Prospección). Donde una misma duda aparecía en varios planes, va una sola vez.

### Ya hecho o en curso, pero todavía necesitan un paso tuyo

1. **Mergear** (cuando esté el PR) `fix/p0-oficios-ferreteria-tenant` @ `e797643`: cierra los P0 de oficios (`updateTrabajo`), ferretería (`crearPresupuestoObra`) e historia clínica (`PATCH`). Hasta que esté en main, Servicios, Ferretería y Vet siguen con el P0 fuera de producción.
2. **Después**, mergear `fix/p0-tenant-lote2` cuando el CTO lo deje listo: es el G1 de taller (`OTService.crearOrden`). Sin eso, Taller no puede apuntar al hito del 60%.
3. **Correr el seed de bar-demo en prod**, desde tu consola, con respaldo antes (`pg_dump`) y sin migraciones nuevas: `npx tsx scripts/seed-bar-demo.ts`. Después hay que abrir la caja a mano en `/dashboard/caja`. Sin esto no hay carta demo, no hay GO de grabación y el eje Demo de Bar no pasa de 2 a 3.
4. El fix de reservas de hotel **ya está en main** (`6ae1232`). No hay merge pendiente de ese P0. Sí falta el smoke en prod (CTO) y tu OK para lo comercial del rubro (más abajo).

### Catálogo e honestidad (no vender stubs)

5. ¿Aprobás recortar esta semana `logistics.fleet_enterprise` y `ops.gps` a «próximamente»? Es el P0 comercial de $480.000 / $12.000 sin código.
6. ¿Aprobás, en paralelo, marcar carriers como estimados, armar el SKU de WMS light con alcance de piloto, y sacar COT/CPE y el ruteador de entregas de lo vendible hasta que dejen de ser stub o `planned`?
7. ¿Se acepta sacar «presupuesto por voz» del copy y de `industry-templates` hasta que exista?
8. ¿Bajamos `reputacion-google` a «próximamente» (está disponible, 95%, $12.500/mes, sin código, listado para gastronomía, vet y taller)?
9. Gimnasio: ¿el precio de lista canónico es $19.900 o $10.000? ¿Hay que bajar `listoPct` (hoy 78) / el estado del SKU hasta que el cobro persista, o alcanza con acotar el copy?
10. ¿Aprobás sacar Agro y cerraduras del discurso comercial (COMERCIAL.md y copy de hotel/IoT) hasta tener código? En Hotel: ¿ocultamos «Cerraduras/Llaves» cuando el proveedor es Mock y declaramos el alcance vendible **sin** llaves digitales?

### Schema y seguridad (piden tu OK explícito)

11. ¿Aprobás DL-1 como único loop de código de Distribuidora de esta semana? Son unique compuestos en 6 maestros (`Deposito`, `Envio`, `HojaRuta`, `ListaPicking`, `Vehiculo`, `DispositivoIoT`). Toca schema y pide plan de colisiones. El de IoT (`DispositivoIoT.codigo`) es el mismo campo: conviene no hacerlo dos veces.
12. ¿«Faltan series» en el tablero es numeración de remitos (se cubre después, en DL-4) o serie de mercadería / SKU (L, fuera del piloto)?

### Packs, precios y condiciones (además del IVA, ya cerrado)

13. Pack Bar: ya es más IVA. Falta cerrar por escrito de dónde salen los ~$5k de KDS/QR, el setup de las primeras 5 cuentas de Rosario vs. la 6ª, y que la tablet la pone el bar.
14. ¿Confirmás con Comercial/Finanzas «Claver Taller Simple» a Starter $29.900 + IVA (y Pro $49.900 + IVA si hay más de 3 usuarios), como está propuesto al final de `PRECIOS_DECISION.md`?
15. IoT: si el rubro avanza, ¿el kit va a $25.000 solo o como add-on del POS? ¿El hardware lo pone el cliente o se revende?

### Primeros tenants y quién hace el onboarding

16. ¿Quién es el primer tenant real de **servicios** y cuándo? (El plan sugiere un oficio de Rosario, con setup presencial en las primeras 5 cuentas.)
17. ¿Hay un **ferretero** candidato para el primer checklist §6? ¿También en Rosario, con la misma regla de setup?
18. ¿Ya hay algún tenant **gym** con checklist §6, o el primero está por armarse?
19. ¿Hay algún cliente **vet o consultorio** real o interesado para el piloto?
20. ¿Hay algún tenant real o piloto de **hotel**? ¿Quién lo pidió? Sin dato en el plan.
21. Cuando Prospección traiga candidatos de los 10 **talleres** de Rosario, ¿quién avisa a Comercial y al rubro de taller para arrancar el §6?

### Alcance de producto (una decisión por tema)

22. Servicios: ¿se cobra el **saldo** por MP o solo la seña? ¿Cuadrilla, fotos, firma, contrato y alquiler de maquinaria quedan vendibles, en piloto o escondidos? ¿`/f/servicios` en prod todavía los promete?
23. Consultorio humano: ¿lo vendemos solo para turnos + cobro (sin historia clínica de personas) hasta definir modelo y política de datos de salud? ¿Separamos vet y consultorio en dos filas del tablero?
24. ¿Corralón sale de «Bloqueado» solo con un piloto escrito, o exige multi-depósito completo?
25. Gimnasio: el primer loop de cobro, ¿pega solo a caja (recomendación del plan) o también factura AFIP / QR de Mercado Pago en el mismo corte?
26. Hotel: ¿lo pasamos de «no listado» a GO_LIVE §3.2 ahora que el P0 está en main? ¿Qué ventana sin incidentes y con qué tenant pide §10? ¿Priorizás Hotel frente a Bar / Ferretería / Servicios? ¿Se puede deprecar `/api/hospitalidad/reservas` a favor de `/api/hoteleria/reservas`? ¿Mercado Pago por tenant sirve para hoteles o pide trabajo extra?
27. IoT: ¿lo priorizás por delante de ferretería y servicios (el tablero dice que no)? ¿ICP inicial: carnicería o farmacia/vet? ¿Canal de aviso inicial: email ahora y WhatsApp después? El SKU no se libera hasta un smoke con sensor real.
28. Taller a GO_LIVE §3.1: el plan lo propone **cuando** pase el 60% sin P0. No pide que lo decidas ahora.
29. ¿Quién valida la nota de cada eje del tablero cuando se cumpla un criterio (vos, Producto, o el bot de rubro con evidencia)?

### No son decisión tuya ahora, pero siguen abiertos en los planes

- ARPU real de servicios, bar, gym, vet, hotel, IoT y distribuidora: sin dato (Finanzas / Research).
- CI de main: 4 tests heredados rojos (legacy-bridge / Protheus). El plan de Bar no los usó como palanca de %.
- Varios bots no pudieron confirmar si su snapshot era el HEAD de `main`; lo que ya se confirmó después (P0 de oficios, ferretería, HC, reservas, G1 en curso) está anotado arriba.

---

*Fin del consolidado. Planes fuente en `/workspace/claver-rubros/*/PLAN.md`. Actualizaciones del 3-dic aplicadas solo donde estaban explícitas en el pedido de este archivo.*
