/**
 * Seed idempotente del tenant DEMO "bar / cervecería" para la demo TikTok.
 *
 * - Empresa "Cervecería Lúpulo Norte (DEMO)", CUIT placeholder DEMO-BAR-0001, rubro bar_restaurant,
 *   modoLite "completo" (sidebar por matriz del rubro).
 * - SIN AFIP (patrón Velde): fiscal_modo_comprobante = ticket_solo + FeatureEmpresa facturacion_afip=false.
 *   El cobro de mesa va por POS modo Mesa en Ticket.
 * - core.claver activo (escrituras /api/pos y /api/caja) + plan Pro (Claver Cloud → "Ingresar ERP").
 * - Carta de EJEMPLO (rotulada demo): categorías con orden y estación derivable (barra/cocina/postres),
 *   2 salones (Salón 1–8, Vereda 9–12), recetas (ListaMateriales tipo "receta") con insumos.
 * - Sidebar: oculta Delivery, Cartelera, Retención, Reservas y Cerraduras SOLO para este tenant
 *   (FeatureEmpresa nav_ocultar_paths).
 * - NO crea usuarios. Precios ARS de ejemplo (nov-2026), editables desde /dashboard/hospitalidad/platos.
 *
 * `resetBarDemo` deja el estado "inicio de grabación": comandas abiertas → canceladas, mesas libres.
 */
import { prisma } from "@/lib/prisma"
import { whereEmpresa } from "@/lib/auth/empresa-guard"
import { saveFiscalEmissionConfig } from "@/lib/fiscal/emission-config"
import { setFeature } from "@/lib/config/rubro-config-service"
import { FEATURE_FACTURACION_AFIP } from "@/lib/fiscal/afip-off-guard"
import { setTenantPlan } from "@/lib/ops/tenant-plan-service"
import { FEATURE_NAV_OCULTAR_PATHS } from "@/lib/comercial/nav-tenant-hide"
import { BAR_DEMO_CUIT, BAR_DEMO_NOMBRE } from "@/lib/hospitalidad/bar-demo-constants"
import { FEATURE_MENU_QR_PEDIDOS } from "@/lib/hospitalidad/comanda-mesa-service"

export const BAR_DEMO_SKU = "core.claver"
export const BAR_DEMO_PLAN = "Pro" as const

export const BAR_DEMO_NAV_OCULTA = [
  "/dashboard/hospitalidad/delivery",
  "/dashboard/hospitalidad/cartelera",
  "/dashboard/clientes/retencion",
  "/dashboard/hospitalidad/reservas",
  "/dashboard/hospitalidad/cerraduras",
] as const

export const BAR_DEMO_CATEGORIAS = [
  { nombre: "Cervezas tiradas", orden: 1 },
  { nombre: "Tragos", orden: 2 },
  { nombre: "Bebidas sin alcohol", orden: 3 },
  { nombre: "Para picar", orden: 4 },
  { nombre: "Burgers y sándwiches", orden: 5 },
  { nombre: "Postres", orden: 6 },
] as const

type Cat = (typeof BAR_DEMO_CATEGORIAS)[number]["nombre"]

/** Carta de ejemplo (DEMO). Precios ARS de referencia nov-2026, no son de un local real. */
export const BAR_DEMO_CARTA: Array<{ codigo: string; nombre: string; descripcion: string; precio: number; categoria: Cat }> = [
  { codigo: "BAR-CER-01", nombre: "Pinta IPA", descripcion: "Pinta 500 ml. Amarga y cítrica.", precio: 7500, categoria: "Cervezas tiradas" },
  { codigo: "BAR-CER-02", nombre: "Pinta Golden", descripcion: "Pinta 500 ml. Rubia y liviana.", precio: 6500, categoria: "Cervezas tiradas" },
  { codigo: "BAR-CER-03", nombre: "Pinta Honey", descripcion: "Pinta 500 ml. Con miel.", precio: 6800, categoria: "Cervezas tiradas" },
  { codigo: "BAR-CER-04", nombre: "Pinta Scottish", descripcion: "Pinta 500 ml. Roja, maltosa.", precio: 7000, categoria: "Cervezas tiradas" },
  { codigo: "BAR-CER-05", nombre: "Pinta Stout", descripcion: "Pinta 500 ml. Negra, café y chocolate.", precio: 7500, categoria: "Cervezas tiradas" },
  { codigo: "BAR-CER-06", nombre: "Media pinta IPA", descripcion: "330 ml.", precio: 5200, categoria: "Cervezas tiradas" },
  { codigo: "BAR-TRA-01", nombre: "Fernet con coca", descripcion: "Fernet y cola, vaso de 500 ml.", precio: 8500, categoria: "Tragos" },
  { codigo: "BAR-TRA-02", nombre: "Gin tonic", descripcion: "Gin, tónica y pepino.", precio: 9500, categoria: "Tragos" },
  { codigo: "BAR-TRA-03", nombre: "Aperol spritz", descripcion: "Aperol, espumante y soda.", precio: 9800, categoria: "Tragos" },
  { codigo: "BAR-TRA-04", nombre: "Negroni", descripcion: "Gin, Campari y vermut rosso.", precio: 10500, categoria: "Tragos" },
  { codigo: "BAR-TRA-05", nombre: "Mojito", descripcion: "Ron, menta, lima y soda.", precio: 9500, categoria: "Tragos" },
  { codigo: "BAR-SIN-01", nombre: "Gaseosa 500 ml", descripcion: "Cola, lima-limón o naranja.", precio: 3800, categoria: "Bebidas sin alcohol" },
  { codigo: "BAR-SIN-02", nombre: "Agua mineral 500 ml", descripcion: "Con o sin gas.", precio: 3200, categoria: "Bebidas sin alcohol" },
  { codigo: "BAR-SIN-03", nombre: "Limonada de la casa", descripcion: "Jarra 1 L con menta y jengibre.", precio: 7500, categoria: "Bebidas sin alcohol" },
  { codigo: "BAR-PIC-01", nombre: "Papas con cheddar y panceta", descripcion: "Porción para compartir.", precio: 11500, categoria: "Para picar" },
  { codigo: "BAR-PIC-02", nombre: "Papas fritas", descripcion: "Porción grande.", precio: 8500, categoria: "Para picar" },
  { codigo: "BAR-PIC-03", nombre: "Nachos con guacamole", descripcion: "Con cheddar y pico de gallo.", precio: 10800, categoria: "Para picar" },
  { codigo: "BAR-PIC-04", nombre: "Rabas", descripcion: "Con alioli y limón.", precio: 16500, categoria: "Para picar" },
  { codigo: "BAR-PIC-05", nombre: "Tabla de fiambres y quesos", descripcion: "Para 2–3 personas.", precio: 19500, categoria: "Para picar" },
  { codigo: "BAR-PIC-06", nombre: "Provoleta", descripcion: "Con orégano y tomates asados.", precio: 9800, categoria: "Para picar" },
  { codigo: "BAR-BUR-01", nombre: "Burger clásica", descripcion: "Medallón 180 g, cheddar, lechuga y tomate. Con papas.", precio: 15500, categoria: "Burgers y sándwiches" },
  { codigo: "BAR-BUR-02", nombre: "Burger doble cheddar y panceta", descripcion: "Doble medallón. Con papas.", precio: 18900, categoria: "Burgers y sándwiches" },
  { codigo: "BAR-BUR-03", nombre: "Burger veggie", descripcion: "Medallón de lentejas. Con papas.", precio: 14500, categoria: "Burgers y sándwiches" },
  { codigo: "BAR-BUR-04", nombre: "Sándwich de bondiola", descripcion: "Bondiola braseada, cebolla y barbacoa.", precio: 16800, categoria: "Burgers y sándwiches" },
  { codigo: "BAR-BUR-05", nombre: "Pizza muzzarella", descripcion: "8 porciones.", precio: 14000, categoria: "Burgers y sándwiches" },
  { codigo: "BAR-POS-01", nombre: "Brownie con helado", descripcion: "", precio: 7800, categoria: "Postres" },
  { codigo: "BAR-POS-02", nombre: "Flan casero con dulce de leche", descripcion: "", precio: 6500, categoria: "Postres" },
]

/** Insumos de ejemplo para recetas (esInsumo=true, no se publican en la carta). */
export const BAR_DEMO_INSUMOS = [
  { codigo: "INS-PAN", nombre: "Pan de papa", unidad: "unidad", costo: 450 },
  { codigo: "INS-MED", nombre: "Medallón de carne 180 g", unidad: "unidad", costo: 2600 },
  { codigo: "INS-CHE", nombre: "Cheddar en fetas", unidad: "unidad", costo: 220 },
  { codigo: "INS-PAP", nombre: "Papa bastón congelada", unidad: "kg", costo: 3800 },
  { codigo: "INS-FER", nombre: "Fernet (botella 750 ml)", unidad: "litro", costo: 14500 },
  { codigo: "INS-COL", nombre: "Gaseosa cola (2,25 L)", unidad: "litro", costo: 1500 },
] as const

export const BAR_DEMO_RECETAS: Array<{ plato: string; componentes: Array<{ insumo: string; cantidad: number; unidad: string }> }> = [
  {
    plato: "BAR-BUR-01",
    componentes: [
      { insumo: "INS-PAN", cantidad: 1, unidad: "unidad" },
      { insumo: "INS-MED", cantidad: 1, unidad: "unidad" },
      { insumo: "INS-CHE", cantidad: 2, unidad: "unidad" },
      { insumo: "INS-PAP", cantidad: 0.25, unidad: "kg" },
    ],
  },
  {
    plato: "BAR-PIC-01",
    componentes: [
      { insumo: "INS-PAP", cantidad: 0.4, unidad: "kg" },
      { insumo: "INS-CHE", cantidad: 4, unidad: "unidad" },
    ],
  },
  {
    plato: "BAR-TRA-01",
    componentes: [
      { insumo: "INS-FER", cantidad: 0.07, unidad: "litro" },
      { insumo: "INS-COL", cantidad: 0.25, unidad: "litro" },
    ],
  },
]

export const BAR_DEMO_SALONES = [
  { nombre: "Salón", mesas: [1, 2, 3, 4, 5, 6, 7, 8] },
  { nombre: "Vereda", mesas: [9, 10, 11, 12] },
] as const

export interface SeedBarDemoResult {
  empresaId: number
  empresaCreada: boolean
  categorias: number
  platos: number
  insumos: number
  recetas: number
  salones: Array<{ id: number; nombre: string; mesas: number }>
  acceso: "claver_cloud_ingresar_erp"
}

export async function seedBarDemo(): Promise<SeedBarDemoResult> {
  const existente = await prisma.empresa.findUnique({ where: { cuit: BAR_DEMO_CUIT }, select: { id: true } })
  const empresa =
    existente ??
    (await prisma.empresa.create({
      data: {
        nombre: BAR_DEMO_NOMBRE,
        razonSocial: BAR_DEMO_NOMBRE,
        cuit: BAR_DEMO_CUIT,
        rubro: "bar_restaurant",
        modoLite: "completo",
      },
      select: { id: true },
    }))
  const empresaId = empresa.id

  // ── Sin AFIP / features / plan (best-effort para no abortar la carta si falta config/plan) ──
  await Promise.all([
    saveFiscalEmissionConfig(empresaId, { modoComprobante: "ticket_solo", permitirTicketSinAfip: true }).catch(() => {}),
    setFeature(empresaId, FEATURE_FACTURACION_AFIP, { activado: false }).catch(() => {}),
    setFeature(empresaId, FEATURE_NAV_OCULTAR_PATHS, {
      activado: true,
      parametros: { paths: [...BAR_DEMO_NAV_OCULTA] },
    }).catch(() => {}),
    setFeature(empresaId, FEATURE_MENU_QR_PEDIDOS, { activado: true }).catch(() => {}),
    prisma.productoComercial
      .upsert({
        where: { sku: BAR_DEMO_SKU },
        create: { sku: BAR_DEMO_SKU, nombre: "Claver POS", descripcion: "ERP Base", precioArs: 0, activo: true },
        update: {},
      })
      .then(() =>
        prisma.suscripcionModulo.upsert({
          where: { empresaId_sku: { empresaId, sku: BAR_DEMO_SKU } },
          create: { empresaId, sku: BAR_DEMO_SKU, activo: true, vigenciaHasta: null, metadata: { origen: "seed_bar_demo" } },
          update: { activo: true, vigenciaHasta: null },
        }),
      )
      .catch(() => {}),
    setTenantPlan(empresaId, BAR_DEMO_PLAN).catch(() => {}),
  ])

  // ── Cliente fallback del POS ─────────────────────────────
  const cf = await prisma.cliente.findFirst({
    where: whereEmpresa(empresaId, { nombre: { contains: "consumidor", mode: "insensitive" } }),
    select: { id: true },
  })
  if (!cf) {
    await prisma.cliente.create({ data: { empresaId, nombre: "Consumidor Final", condicionIva: "Consumidor Final" } })
  }

  // ── Categorías ───────────────────────────────────────────
  const catIds = new Map<string, number>()
  await Promise.all(
    BAR_DEMO_CATEGORIAS.map(async (c) => {
      const found = await prisma.categoria.findFirst({ where: whereEmpresa(empresaId, { nombre: c.nombre }), select: { id: true } })
      const row = found
        ? await prisma.categoria.update({ where: { id: found.id }, data: { orden: c.orden, activo: true }, select: { id: true } })
        : await prisma.categoria.create({ data: { empresaId, nombre: c.nombre, orden: c.orden }, select: { id: true } })
      catIds.set(c.nombre, row.id)
    }),
  )

  // ── Carta (platos publicados) ────────────────────────────
  const prodIds = new Map<string, number>()
  await Promise.all(
    BAR_DEMO_CARTA.map(async (p) => {
      const row = await prisma.producto.upsert({
        where: { empresaId_codigo: { empresaId, codigo: p.codigo } },
        create: {
          empresaId,
          codigo: p.codigo,
          nombre: p.nombre,
          descripcion: p.descripcion || null,
          precioVenta: p.precio,
          porcentajeIva: 21,
          esPlato: true,
          activo: true,
          tipoProducto: "bien",
          categoriaId: catIds.get(p.categoria),
        },
        update: {
          nombre: p.nombre,
          descripcion: p.descripcion || null,
          precioVenta: p.precio,
          esPlato: true,
          activo: true,
          deletedAt: null,
          categoriaId: catIds.get(p.categoria),
        },
        select: { id: true },
      })
      prodIds.set(p.codigo, row.id)
    }),
  )

  // ── Insumos ──────────────────────────────────────────────
  await Promise.all(
    BAR_DEMO_INSUMOS.map(async (i) => {
      const row = await prisma.producto.upsert({
        where: { empresaId_codigo: { empresaId, codigo: i.codigo } },
        create: {
          empresaId,
          codigo: i.codigo,
          nombre: i.nombre,
          precioVenta: 0,
          precioCompra: i.costo,
          unidad: i.unidad,
          esInsumo: true,
          esPlato: false,
          activo: true,
        },
        update: { nombre: i.nombre, precioCompra: i.costo, unidad: i.unidad, esInsumo: true, esPlato: false, activo: true },
        select: { id: true },
      })
      prodIds.set(i.codigo, row.id)
    }),
  )

  // ── Recetas (best-effort en paralelo) ──
  await Promise.all(
    BAR_DEMO_RECETAS.map(async (r) => {
      const productoId = prodIds.get(r.plato)!
      const plato = BAR_DEMO_CARTA.find((p) => p.codigo === r.plato)!
      const bom = await prisma.listaMateriales.upsert({
        where: { codigo: `REC-${productoId}` },
        create: { codigo: `REC-${productoId}`, nombre: `Receta ${plato.nombre}`, tipo: "receta", empresaId, productoId },
        update: { nombre: `Receta ${plato.nombre}`, tipo: "receta", activo: true },
        select: { id: true },
      })
      await prisma.componenteBOM.deleteMany({ where: { bomId: bom.id } })
      await prisma.componenteBOM.createMany({
        data: r.componentes.map((c) => ({
          bomId: bom.id,
          productoId: prodIds.get(c.insumo)!,
          cantidad: c.cantidad,
          unidad: c.unidad,
        })),
      })
    }),
  ).catch(() => {})

  // ── Salones y mesas ──────────────────────────────────────
  const salones: SeedBarDemoResult["salones"] = []
  await Promise.all(
    BAR_DEMO_SALONES.map(async (s) => {
      const found = await prisma.salon.findFirst({ where: whereEmpresa(empresaId, { nombre: s.nombre }), select: { id: true } })
      const salon = found ?? (await prisma.salon.create({ data: { empresaId, nombre: s.nombre }, select: { id: true } }))
      await Promise.all(
        s.mesas.map((numero) =>
          prisma.mesa.upsert({
            where: { salonId_numero: { salonId: salon.id, numero } },
            create: { salonId: salon.id, numero, capacidad: numero % 3 === 0 ? 6 : 4 },
            update: {},
          }),
        ),
      )
      salones.push({ id: salon.id, nombre: s.nombre, mesas: s.mesas.length })
    }),
  )

  return {
    empresaId,
    empresaCreada: !existente,
    categorias: BAR_DEMO_CATEGORIAS.length,
    platos: BAR_DEMO_CARTA.length,
    insumos: BAR_DEMO_INSUMOS.length,
    recetas: BAR_DEMO_RECETAS.length,
    salones,
    acceso: "claver_cloud_ingresar_erp",
  }
}

/** Estado "inicio de grabación": comandas abiertas → canceladas y todas las mesas libres. No toca caja ni ventas. */
export async function resetBarDemo(): Promise<{ empresaId: number; comandasCanceladas: number; mesasLiberadas: number }> {
  const empresa = await prisma.empresa.findUnique({ where: { cuit: BAR_DEMO_CUIT }, select: { id: true } })
  if (!empresa) throw new Error("Bar demo no existe: correr primero scripts/seed-bar-demo.ts")
  const c = await prisma.comanda.updateMany({
    where: { estado: { notIn: ["cerrada", "cancelada"] }, mesa: { salon: { empresaId: empresa.id } } },
    data: { estado: "cancelada" },
  })
  const m = await prisma.mesa.updateMany({ where: { salon: { empresaId: empresa.id } }, data: { estado: "libre" } })
  return { empresaId: empresa.id, comandasCanceladas: c.count, mesasLiberadas: m.count }
}
