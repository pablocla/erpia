"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, Car, LayoutDashboard, Receipt, ShoppingBag } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type PreviewTab = "tablero" | "pos" | "vertical"

const TABS: {
  id: PreviewTab
  label: string
  icon: typeof LayoutDashboard
  demoHref: string
  demoLabel: string
  extraHref?: string
  extraLabel?: string
}[] = [
  {
    id: "tablero",
    label: "Tablero y Caja",
    icon: LayoutDashboard,
    demoHref: "/demo/ferreteria",
    demoLabel: "Probar demo Comercio",
  },
  {
    id: "pos",
    label: "Mostrador POS",
    icon: ShoppingBag,
    demoHref: "/demo/kiosco",
    demoLabel: "Probar demo POS",
  },
  {
    id: "vertical",
    label: "Autos y Oficios",
    icon: Car,
    demoHref: "/agencia/demo",
    demoLabel: "Ver vidriera demo",
    extraHref: "/tasar",
    extraLabel: "Probar Tasador gratis",
  },
]

export function ClaverProductPreview() {
  const [tab, setTab] = useState<PreviewTab>("tablero")
  const active = TABS.find((t) => t.id === tab) ?? TABS[0]

  return (
    <section className="border-b border-[var(--border)] bg-[var(--muted)]/30 py-14 sm:py-18">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Vista del sistema
            </p>
            <h2 className="mt-1 font-[var(--font-fraunces)] text-3xl font-semibold tracking-tight sm:text-4xl">
              Mirá cómo se ve Claver por dentro
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[var(--muted-foreground)] sm:text-base">
              Interfaz limpia pensada para operar desde computadora o celular sin perder tiempo buscando menús.
            </p>
          </div>

          <div className="inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  tab === t.id
                    ? "bg-primary text-primary-foreground"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
                )}
              >
                <t.icon className="h-3.5 w-3.5" aria-hidden />
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Marco estilo ClearTrack (sidebar navy + 3 planos) */}
        <div className="mt-8 overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
          <div className="grid md:grid-cols-[210px_1fr]">
            {/* Sidebar Navy */}
            <aside className="hidden bg-[#0F172A] p-4 text-slate-300 md:flex md:flex-col md:justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-white font-semibold text-sm">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold">
                    C
                  </span>
                  Claver ERP
                </div>
                <div className="space-y-1 text-xs">
                  {["Inicio", "Mostrador POS", "Caja y Cierre Z", "Stock", "Clientes / Fiado", "Factura ARCA"].map(
                    (item, idx) => (
                      <div
                        key={item}
                        className={cn(
                          "rounded-lg px-2.5 py-2",
                          idx === 0 ? "bg-blue-600 text-white font-semibold" : "text-slate-300",
                        )}
                      >
                        {item}
                      </div>
                    ),
                  )}
                </div>
              </div>
              <div className="rounded-lg bg-slate-800/80 p-2.5 text-[11px] text-slate-300">
                <p className="font-semibold text-white">Plan Activo · Trial</p>
                <p className="text-slate-400">14 días libres en ARS</p>
              </div>
            </aside>

            {/* Contenido principal */}
            <div className="bg-slate-50 p-5 sm:p-6 space-y-5 text-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {active.label}
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {tab === "tablero" && "Resumen operativo del día"}
                    {tab === "pos" && "Caja #1 Abierta · Cobro rápido F12"}
                    {tab === "vertical" && "Stock Automotor USD/ARS y Legajo 08"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {active.extraHref && active.extraLabel && (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={active.extraHref}>{active.extraLabel}</Link>
                    </Button>
                  )}
                  <Button size="sm" asChild>
                    <Link href={active.demoHref}>
                      {active.demoLabel}
                      <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
                    </Link>
                  </Button>
                </div>
              </div>

              {tab === "tablero" && (
                <div className="grid gap-3 sm:grid-cols-4">
                  {[
                    { k: "Ventas del día", v: "$ 482.500", sub: "24 tickets emitidos" },
                    { k: "Efectivo en caja", v: "$ 164.200", sub: "Turno mañana OK" },
                    { k: "Cobrado MP / QR", v: "$ 318.300", sub: "Conciliado" },
                    { k: "Alertas de stock", v: "3 items", sub: "Bajo punto de pedido" },
                  ].map((kpi) => (
                    <div key={kpi.k} className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <p className="text-xs text-slate-500">{kpi.k}</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums">{kpi.v}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{kpi.sub}</p>
                    </div>
                  ))}
                </div>
              )}

              {tab === "pos" && (
                <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
                    <div className="flex justify-between font-semibold border-b pb-2 text-slate-500">
                      <span>Artículo</span>
                      <span>Subtotal</span>
                    </div>
                    {[
                      ["Taladro Percutor 650W × 1", "$ 89.900"],
                      ["Caja Tornillos 8×2 × 2", "$ 14.400"],
                      ["Disco Corte Metal × 4", "$ 11.200"],
                    ].map(([name, val]) => (
                      <div key={name} className="flex justify-between py-1">
                        <span>{name}</span>
                        <span className="font-mono font-semibold">{val}</span>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-semibold text-blue-700">Total a cobrar</p>
                      <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                        $ 115.500
                      </p>
                    </div>
                    <div className="mt-4 flex items-center gap-2 text-xs font-medium text-blue-800">
                      <Receipt className="h-4 w-4" />
                      Ticket interno o Factura ARCA
                    </div>
                  </div>
                </div>
              )}

              {tab === "vertical" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { car: "Toyota Hilux SRX 2022", price: "US$ 39.500", tag: "Propia · Legajo 100%" },
                    { car: "VW Amarok V6 2021", price: "US$ 35.800", tag: "Consignación 5%" },
                    { car: "VW Gol Trend 2018", price: "$ 12.400.000", tag: "Publicada en ML" },
                  ].map((u) => (
                    <div key={u.car} className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <p className="text-xs font-semibold text-slate-900">{u.car}</p>
                      <p className="mt-1 font-mono text-lg font-bold tabular-nums text-blue-700">
                        {u.price}
                      </p>
                      <span className="mt-2 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                        {u.tag}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
