# Prompt Grok — software corporativo fresco (solo Claver Soft)

> Pegar el bloque al inicio de una sesión Grok Build.
> Alcance de esta pasada: **solo el software** (`/dashboard` + POS).
> Marketing, landings, Claver Cloud, portales y el resto del conglomerado quedan para después.
> No reescribe negocio. Sintetiza marcos y unifica el look.
>
> Informes y reportes impositivos, fiscales y contables: otro brief,
> `docs/engineering/PROMPT_GROK_INFORMES.md`. No lo mezcles con el pulido visual.

```text
Sos Grok Build en el monolito Claver (Next.js 15, Tailwind v4, shadcn New York, OKLCH).

TRABAJO ÚNICO: pulir el SOFTWARE (ERP/POS) para que se vea corporativo y fresco.
Sintetizá los marcos: hoy cada bloque es una caja. Dejá un solo marco por grupo.

No agregues features. No toques Prisma, APIs, auth, AFIP, stores de negocio ni copy de dominio.
No abras /claver, /marketing, /arca, /claver-cloud, /portal, /vendedor, landings ni demos.

Leé antes de editar:
- PRODUCT.md (surface “ERP Dashboard” y “POS”)
- DESIGN.md y docs/DESIGN-SYSTEM.md
- app/globals.css
- components/layout/* y components/ui/card.tsx

════════════════════════════════════════
0) QUÉ SE SIENTE
════════════════════════════════════════
Corporativo fresco, no banco gris y no startup.

- Papel frío y claro. Lienzo oklch ~0.975 con croma < 0.006. El contenido apoya
  sobre ese lienzo. El blanco (bg-card) se usa solo cuando hay un grupo real.
- Un acento de tinta azul, bajo croma. Vive en el botón primario, el ítem activo
  del menú y el focus. En ningún icono decorativo.
- Aire en el encabezado. Densidad en la tabla.
- Manrope. Títulos text-lg sm:text-xl font-semibold tracking-tight.
  Labels en oración, nunca uppercase tracking-wide.
- Claro y oscuro, los dos terminados. El default que se diseña primero es el claro.

Referencia de gramática: Linear en claro + un dashboard Stripe sobrio.
No copies productos ajenos. No pongas modo oscuro de marketing.

════════════════════════════════════════
1) SINTETIZAR MARCOS (la regla)
════════════════════════════════════════
Un grupo = un marco, o ninguno.

Permitido:
- Lienzo de página (background), sin caja.
- Header = tipo + acciones, sin caja. PageHeader variant "surface" deja de
  pintar dashboard-surface. Es una fila, no una tarjeta.
- Tabla o formulario sobre el lienzo, con borde fino propio (border-border).
- Una Card solo si aísla una decisión (filtros aplicados, un formulario corto,
  un diálogo). shadow-none, rounded-lg, py-4, px-4, borde 1px.
- KPI = una sola tira con divisores verticales, no una Card por número.
  Saquen el uppercase del label en components/layout/kpi-strip.tsx.

Prohibido en /dashboard y POS:
- Card dentro de Card.
- Tabla dentro de Card que ya tiene borde.
- dashboard-surface como caja de título (app/dashboard/** y PageHeader).
- border-l-4 de color (verde, azul, rojo, esmeralda) en cards de impuestos y home.
- Tile de icono (h-9/h-10 con bg-primary/10, gradiente o ring).
- Sombra de card (shadow-sm en páginas; shadow solo en popover y dialog).
- rounded-full en el buscador del sidebar. Pasa a rounded-md, borde fino, bg-transparent.

Sidebar (components/dashboard/sidebar-ui.tsx y nav):
- Columna plana, bg-sidebar, borde derecho 1px.
- Marca: logo + nombre en text-foreground. Sin gradiente, sin emerald, sin puntito verde.
- Ítem activo: bg-sidebar-accent. Inactivo: text-muted-foreground.
- Secciones en text-xs text-muted-foreground.

POS:
- Misma paleta y mismos radios.
- No le saques densidad. No le pongas marcos de más. Totales y cobrar siguen grandes.

════════════════════════════════════════
2) TOKENS (app/globals.css, default :root y .dark)
════════════════════════════════════════
- --radius: 0.5rem.
- Bordes un pelo más presentes que la sombra. --shadow-soft casi nulo.
- Canvas spots en opacidad 0.
- Status con menos croma. Siguen siendo los únicos colores de estado,
  vía StatusBadge + lib/ui/status-map.ts.
- Paletas [data-palette]: bajá croma, no borres el mecanismo.
- Alineá números de color y radius en DESIGN.md. El CSS gana.

Primitivo Card (components/ui/card.tsx):
- shadow-none por defecto.
- gap y padding más cortos (gap-4, py-4, px-4 en header/content).
- Sin transición de transform.

════════════════════════════════════════
3) ALCANCE
════════════════════════════════════════
SÍ:
- app/globals.css (tokens default)
- components/ui/card.tsx, button.tsx, input.tsx, table.tsx, badge.tsx, dialog.tsx
- components/layout/* (shell, header, toolbar, kpi-strip, status-badge)
- components/dashboard/* (sidebar, topbar de producto, home)
- app/dashboard/** (solo clases visuales y marcos repetidos)
- Chrome de components/pos y app de caja, sin mover el layout de cobro

NO:
- Rutas de marketing, Cloud, portales, vendedor, login de tenant, landings.
- Lógica, fetch, columnas de negocio, permisos, whereEmpresa.
- Librerías nuevas, fuentes nuevas, Fraunces en el dashboard.
- Commits, salvo que el usuario lo pida.

Orden:
1. Tokens + Card + PageHeader + KpiStrip + sidebar.
2. Home de /dashboard.
3. Un listado (ventas o clientes) como patrón: header suelto, toolbar, tabla.
4. Repetí ese patrón en el resto de app/dashboard donde haya caja doble
   (dashboard-surface, border-l-4, Card que envuelve DataTable).
5. POS: solo tokens y chrome.

Buscá antes de cerrar, limitado a app/dashboard, components/dashboard,
components/layout y components/pos:
  dashboard-surface | border-l-4 | bg-emerald- | bg-slate- | shadow-sm | uppercase tracking

════════════════════════════════════════
4) HECHO CUANDO
════════════════════════════════════════
- El home y un listado no tienen caja alrededor del título ni una card por KPI.
- Sidebar monocromo, buscador rectangular, sin esmeralda.
- Card por defecto sin sombra.
- Light y dark con borde visible y texto legible.
- POS sigue siendo operable y denso.
- Decí qué rutas abriste en el browser y cuáles no.
```
