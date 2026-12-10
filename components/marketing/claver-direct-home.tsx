"use client"

import { useState } from "react"
import Link from "next/link"
import {
  ArrowRight,
  Car,
  Check,
  ClipboardList,
  CreditCard,
  Dumbbell,
  Layers,
  Menu,
  MessageCircle,
  Play,
  Receipt,
  ShieldCheck,
  Store,
  Utensils,
  X,
} from "lucide-react"
import { BrandLogo } from "@/components/marketing/brand-logo"
import { ClaverProductPreview } from "@/components/marketing/claver-product-preview"
import { PactarImplementacionArca } from "@/components/comercial/pactar-implementacion-arca"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  CLAVER_BUNDLES,
  CLAVER_CORE,
  PRICING_META,
  formatArs,
} from "@/lib/marketing/pricing-catalog"
import {
  CLAVER_PRECIOS_ANUAL_ARS,
  CLAVER_PRECIOS_MENSUAL_ARS,
  calcularAnualNeto,
} from "@/lib/comercial/precios"
import { INTAKE_BOT_OPEN_EVENT } from "@/lib/marketing/intake-bot-engine"
import { buildClaverWhatsappUrl } from "@/lib/brand"

type BillingCycle = "monthly" | "annual"

interface ClaverDirectHomeProps {
  /** Precio mensual del plan Mostrador / POS (`OFERTA_POS_ANCLA.precioPackArs`) */
  posMonthly?: number
  /** Setup one-shot opcional (`SETUP_FEE_ARS`) */
  setupFeeArs?: number
}

function buildWhatsappUrl(message: string): string {
  return buildClaverWhatsappUrl(message)
}

const RUBROS_DESTACADOS = [
  {
    id: "comercio",
    badge: "Mostrador",
    title: "Comercio, Almacén y Ferretería",
    description: "POS rápido en mostrador, control de stock, caja diaria y libreta de fiado.",
    icon: Store,
    demoHref: "/demo/ferreteria",
    startHref: "/login/register?activar=pos.core",
  },
  {
    id: "concesionaria",
    badge: "Automotor",
    title: "Agencia de Autos / Concesionaria",
    description:
      "Flota USD/ARS, publicación directa en Mercado Libre Autos, tasador y seguimiento WhatsApp.",
    icon: Car,
    demoHref: "/demo/concesionaria",
    startHref: "/login/register?activar=concesionaria",
  },
  {
    id: "oficios",
    badge: "Servicios",
    title: "Oficios y Servicios",
    description: "Presupuestos en 3 opciones por link, registro de seña, agenda y saldos pendientes.",
    icon: ClipboardList,
    demoHref: "/demo/oficios",
    startHref: "/login/register?activar=oficios",
  },
  {
    id: "gimnasio",
    badge: "Socios",
    title: "Gimnasio y Club",
    description: "Padrón de socios, vencimiento de cuotas en semáforo y cobro manual en caja.",
    icon: Dumbbell,
    demoHref: "/demo/gimnasio",
    startHref: "/login/register?activar=gimnasio",
  },
  {
    id: "gastronomia",
    badge: "Salón y cocina",
    title: "Gastronomía y Bar",
    description: "Mesas, comandas KDS en cocina, carta QR y cierre de caja por turno.",
    icon: Utensils,
    demoHref: "/demo/bar_restaurant",
    startHref: "/login/register?activar=gastronomia",
  },
] as const

export function ClaverDirectHome({
  posMonthly = CLAVER_PRECIOS_MENSUAL_ARS.starter,
  setupFeeArs = CLAVER_PRECIOS_MENSUAL_ARS.setup,
}: ClaverDirectHomeProps) {
  const [navOpen, setNavOpen] = useState(false)
  const [billing, setBilling] = useState<BillingCycle>("monthly")

  const omnicanalBundle =
    CLAVER_BUNDLES.find((b) => b.id === "omnicanal") ?? {
      priceMonthly: CLAVER_PRECIOS_MENSUAL_ARS.omnicanalAddon,
      priceAnnual: CLAVER_PRECIOS_ANUAL_ARS.omnicanalAddon,
    }

  const posAnnual = calcularAnualNeto(posMonthly)
  const coreMonthly = CLAVER_CORE.priceMonthly
  const coreAnnual = CLAVER_CORE.priceAnnual
  const omniMonthly = coreMonthly + omnicanalBundle.priceMonthly
  const omniAnnual = coreAnnual + omnicanalBundle.priceAnnual

  const displayMonthly = (monthly: number, annual: number) =>
    billing === "monthly" ? monthly : Math.round(annual / 12)

  const waSalesUrl = buildWhatsappUrl(
    "Hola Claver, quiero consultar para activar el software en mi negocio.",
  )

  return (
    <div
      data-page="landing"
      className="min-h-screen overflow-x-hidden bg-[var(--background)] text-[var(--foreground)] antialiased"
    >
      {/* ── Header sticky limpio (1 fila) ── */}
      <header className="sticky top-0 z-50 border-b border-[var(--border)] bg-[var(--background)]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Claver, inicio">
            <BrandLogo size="sm" theme="light" variant="group-full" />
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[var(--muted-foreground)] md:flex">
            <a href="#rubros" className="transition hover:text-[var(--foreground)]">
              Rubros
            </a>
            <a href="#precios" className="transition hover:text-[var(--foreground)]">
              Precios
            </a>
            <Link href="/demo" className="transition hover:text-[var(--foreground)]">
              Demos en vivo
            </Link>
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <Button variant="ghost" size="sm" className="text-[var(--muted-foreground)]" asChild>
              <Link href="/login">Ingresar</Link>
            </Button>
            <Button
              size="sm"
              className="bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
              asChild
            >
              <Link href="/login/register?activar=pos.core" data-meta-event="Lead">
                Empezar gratis
                <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden />
              </Link>
            </Button>
          </div>

          <button
            type="button"
            className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--foreground)] md:hidden"
            onClick={() => setNavOpen((open) => !open)}
            aria-expanded={navOpen}
            aria-label={navOpen ? "Cerrar menú" : "Abrir menú"}
          >
            {navOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {navOpen && (
          <nav
            className="border-t border-[var(--border)] bg-[var(--background)] px-4 py-3 md:hidden"
            aria-label="Menú móvil"
          >
            <div className="flex flex-col gap-1">
              <a
                href="#rubros"
                onClick={() => setNavOpen(false)}
                className="min-h-11 rounded-lg px-3 py-2.5 text-sm font-medium"
              >
                Rubros
              </a>
              <a
                href="#precios"
                onClick={() => setNavOpen(false)}
                className="min-h-11 rounded-lg px-3 py-2.5 text-sm font-medium"
              >
                Precios
              </a>
              <Link
                href="/demo"
                onClick={() => setNavOpen(false)}
                className="min-h-11 rounded-lg px-3 py-2.5 text-sm font-medium"
              >
                Demos en vivo
              </Link>
              <Link
                href="/login"
                onClick={() => setNavOpen(false)}
                className="min-h-11 rounded-lg px-3 py-2.5 text-sm text-[var(--muted-foreground)]"
              >
                Ingresar
              </Link>
              <Link
                href="/login/register?activar=pos.core"
                data-meta-event="Lead"
                onClick={() => setNavOpen(false)}
                className="mt-1 min-h-11 rounded-lg bg-primary px-3 py-2.5 text-center text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Empezar gratis
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main>
        {/* ── Hero ultra-direccional ── */}
        <section className="border-b border-[var(--border)] pt-12 pb-14 sm:pt-16 sm:pb-18">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="inline-flex rounded-full border border-[var(--border)] bg-[var(--card)] px-3.5 py-1 text-xs font-semibold text-[var(--foreground)]">
                Software de gestión + Factura AFIP / ARCA · Argentina
              </p>
              <h1 className="mt-5 font-[var(--font-fraunces)] text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                Elegí tu rubro. Probá la demo o comprá en 2 minutos.
              </h1>
              <p className="mt-4 text-base leading-relaxed text-[var(--muted-foreground)] sm:text-lg">
                Caja, stock, facturación electrónica ARCA y herramientas pensadas para tu actividad.
                Sin reuniones obligatorias ni contratos eternos.
              </p>

              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button
                  size="lg"
                  className="h-12 w-full bg-primary px-6 text-base font-semibold text-primary-foreground hover:bg-primary/90 sm:w-auto"
                  asChild
                >
                  <Link href="/login/register?activar=pos.core" data-meta-event="Lead">
                    Probar 14 días gratis
                    <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-12 w-full px-6 text-base font-semibold sm:w-auto"
                  asChild
                >
                  <a href="#precios">Ver precios y comprar</a>
                </Button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                <Link
                  href="/demo"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--foreground)] underline-offset-4 hover:underline"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden />
                  Probar una demo en vivo sin crear cuenta →
                </Link>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event(INTAKE_BOT_OPEN_EVENT))}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                  ¿Tenés una duda? Hablá con el asistente
                </button>
                <a
                  href={buildWhatsappUrl("Hola! Vi Claver y quiero atención personalizada para mi negocio.")}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-track="WhatsApp Hero"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400 underline-offset-4 hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                  WhatsApp directo
                </a>
              </div>
            </div>

            {/* Strip de confianza operativa real */}
            <div className="mt-12 grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-8 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
                <Receipt className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span className="font-medium leading-snug">
                  Certificado ARCA autogestionado (CSR en 1 clic)
                </span>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
                <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span className="font-medium leading-snug">
                  Pagás en ARS con Mercado Pago
                </span>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span className="font-medium leading-snug">
                  Datos aislados por empresa
                </span>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span className="font-medium leading-snug">
                  Cancelás cuando quieras
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* ── Selector directo por rubro ── */}
        <section id="rubros" className="scroll-mt-20 border-b border-[var(--border)] py-14 sm:py-18">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  Por actividad
                </p>
                <h2 className="mt-1 font-[var(--font-fraunces)] text-3xl font-semibold tracking-tight sm:text-4xl">
                  Elegí tu rubro y probalo hoy
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-[var(--muted-foreground)] sm:text-base">
                  Cada cuenta arranca solo con las pantallas de tu negocio. Sin menús de sobra.
                </p>
              </div>
              <Button variant="outline" size="sm" asChild className="w-fit shrink-0">
                <Link href="/demo">Ver todos los rubros</Link>
              </Button>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {RUBROS_DESTACADOS.map((rubro) => (
                <article
                  key={rubro.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-primary">
                        <rubro.icon className="h-5 w-5" aria-hidden />
                      </div>
                      <span className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-0.5 text-xs font-medium text-[var(--muted-foreground)]">
                        {rubro.badge}
                      </span>
                    </div>
                    <h3 className="mt-4 font-[var(--font-fraunces)] text-xl font-semibold leading-snug">
                      {rubro.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                      {rubro.description}
                    </p>
                    {rubro.id === "concesionaria" && (
                      <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium">
                        <Link
                          href="/agencia/demo"
                          className="text-primary underline underline-offset-2 hover:text-primary/80"
                        >
                          Ver vidriera pública
                        </Link>
                        <Link
                          href="/tasar"
                          className="text-primary underline underline-offset-2 hover:text-primary/80"
                        >
                          Tasador de autos gratis →
                        </Link>
                      </div>
                    )}
                  </div>

                  <div className="mt-6 flex items-center gap-2">
                    <Button variant="outline" size="sm" className="flex-1" asChild>
                      <Link href={rubro.demoHref} data-meta-event="Lead">
                        Probar demo
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      className="flex-1 bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
                      asChild
                    >
                      <Link href={rubro.startHref} data-meta-event="Lead">
                        Empezar
                        <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden />
                      </Link>
                    </Button>
                  </div>
                </article>
              ))}

              {/* Tarjeta 6: Más rubros listos */}
              <article className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-primary">
                      <Layers className="h-5 w-5" aria-hidden />
                    </div>
                    <span className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-0.5 text-xs font-medium text-[var(--muted-foreground)]">
                      Catálogo
                    </span>
                  </div>
                  <h3 className="mt-4 font-[var(--font-fraunces)] text-xl font-semibold leading-snug">
                    Más rubros listos
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                    Elegí demo directa para{" "}
                    <Link
                      href="/demo/taller_mecanico"
                      className="font-medium text-[var(--foreground)] underline underline-offset-2"
                    >
                      Taller mecánico
                    </Link>
                    ,{" "}
                    <Link
                      href="/demo/ong_reprocann"
                      className="font-medium text-[var(--foreground)] underline underline-offset-2"
                    >
                      ONG REPROCANN
                    </Link>{" "}
                    o{" "}
                    <Link
                      href="/demo/veterinaria"
                      className="font-medium text-[var(--foreground)] underline underline-offset-2"
                    >
                      Veterinaria
                    </Link>
                    .
                  </p>
                </div>

                <div className="mt-6 flex items-center gap-2">
                  <Button variant="outline" size="sm" className="flex-1" asChild>
                    <Link href="/demo">Ver catálogo</Link>
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1 bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
                    asChild
                  >
                    <Link href="/login/register?activar=pyme" data-meta-event="Lead">
                      ERP completo
                      <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden />
                    </Link>
                  </Button>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* ── Prueba visual interactiva del sistema ── */}
        <ClaverProductPreview />

        {/* ── Precios transparentes y compra directa ── */}
        <section id="precios" className="scroll-mt-20 border-b border-[var(--border)] py-14 sm:py-18">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Precios claros en {PRICING_META.currency}
              </p>
              <h2 className="mt-1 font-[var(--font-fraunces)] text-3xl font-semibold tracking-tight sm:text-4xl">
                Pagás lo que usás. Sin pedir cotización para saber el precio.
              </h2>
              <p className="mt-2 text-sm text-[var(--muted-foreground)] sm:text-base">
                {PRICING_META.vatNote}. Activás el plan con Mercado Pago cuando quieras, o probás 14 días gratis.
              </p>

              {/* Toggle Mensual / Anual */}
              <div className="mt-6 inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] p-1">
                <button
                  type="button"
                  onClick={() => setBilling("monthly")}
                  className={cn(
                    "rounded-full px-4 py-1.5 text-sm font-semibold transition",
                    billing === "monthly"
                      ? "bg-primary text-primary-foreground"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
                  )}
                >
                  Mensual
                </button>
                <button
                  type="button"
                  onClick={() => setBilling("annual")}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition",
                    billing === "annual"
                      ? "bg-primary text-primary-foreground"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
                  )}
                >
                  Anual
                  <span className="rounded-full bg-[var(--background)] px-2 py-0.5 text-[10px] font-bold text-[var(--foreground)]">
                    {PRICING_META.annualDiscountLabel}
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {/* Plan 1: Mostrador / POS */}
              <article className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    Plan Mostrador / POS
                  </p>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-[var(--font-fraunces)] text-3xl font-bold font-mono tabular-nums">
                      {formatArs(displayMonthly(posMonthly, posAnnual))}
                    </span>
                    <span className="text-xs text-[var(--muted-foreground)]">/mes + IVA</span>
                  </div>
                  {billing === "annual" && (
                    <p className="mt-1 text-xs font-medium text-primary">
                      {formatArs(posAnnual)}/año + IVA (ahorrás 2 meses)
                    </p>
                  )}
                  <p className="mt-3 text-sm text-[var(--muted-foreground)]">
                    Para comercios que quieren cobrar rápido y ordenar stock desde el día uno.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm">
                    {[
                      "POS rápido y ticket interno",
                      "Control de stock y precios",
                      "Apertura y cierre de caja diaria",
                      "Cuenta corriente y libreta de fiado",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-7 space-y-2.5">
                  <Button variant="outline" size="lg" className="w-full font-semibold" asChild>
                    <Link href="/login/register?activar=pos.core" data-meta-event="Lead">
                      Probar 14 días gratis
                    </Link>
                  </Button>
                  <Link
                    href="/login/register?activar=pos.core&next=/dashboard/mi-plan"
                    data-meta-event="Lead"
                    className="block text-center text-xs font-semibold text-primary underline-offset-2 hover:underline"
                  >
                    Comprar ahora con Mercado Pago →
                  </Link>
                </div>
              </article>

              {/* Plan 2: Claver Core + Tu Rubro (Más elegido) */}
              <article className="flex flex-col justify-between rounded-2xl border-2 border-primary bg-[var(--card)] p-6 shadow-sm">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                      Claver Core + Tu Rubro
                    </p>
                    <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
                      Más elegido
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-[var(--font-fraunces)] text-3xl font-bold font-mono tabular-nums">
                      {formatArs(displayMonthly(coreMonthly, coreAnnual))}
                    </span>
                    <span className="text-xs text-[var(--muted-foreground)]">/mes + IVA</span>
                  </div>
                  {billing === "annual" && (
                    <p className="mt-1 text-xs font-medium text-primary">
                      {formatArs(coreAnnual)}/año + IVA (ahorrás 2 meses)
                    </p>
                  )}
                  <p className="mt-3 text-sm text-[var(--muted-foreground)]">
                    Todo el sistema operativo + facturación oficial ARCA y módulo vertical de tu rubro.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm">
                    {[
                      "Todo lo del Plan Mostrador / POS",
                      "Factura electrónica ARCA (A, B y C)",
                      "Compras, stock multi-depósito y 3 usuarios",
                      "Módulo vertical: Concesionaria, Oficios, Gym, Restó, Taller u ONG",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-7 space-y-2.5">
                  <Button
                    size="lg"
                    className="w-full bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
                    asChild
                  >
                    <Link href="/login/register?activar=pyme" data-meta-event="Lead">
                      Empezar 14 días gratis
                      <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                    </Link>
                  </Button>
                  <Link
                    href="/login/register?activar=pyme&next=/dashboard/mi-plan"
                    data-meta-event="Lead"
                    className="block text-center text-xs font-semibold text-primary underline-offset-2 hover:underline"
                  >
                    Comprar ahora con Mercado Pago →
                  </Link>
                </div>
              </article>

              {/* Plan 3: Omnicanal Argentina */}
              <article className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    Omnicanal Argentina
                  </p>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-[var(--font-fraunces)] text-3xl font-bold font-mono tabular-nums">
                      {formatArs(displayMonthly(omniMonthly, omniAnnual))}
                    </span>
                    <span className="text-xs text-[var(--muted-foreground)]">/mes + IVA</span>
                  </div>
                  {billing === "annual" && (
                    <p className="mt-1 text-xs font-medium text-primary">
                      {formatArs(omniAnnual)}/año + IVA (ahorrás 2 meses)
                    </p>
                  )}
                  <p className="mt-3 text-sm text-[var(--muted-foreground)]">
                    Un único stock sincronizado entre mostrador, Mercado Libre y tu tienda online.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm">
                    {[
                      "Todo Claver Core + Facturación ARCA",
                      "Sincronización Mercado Libre",
                      "Tienda Nube, Shopify o WooCommerce",
                      "Cobros y conciliación Mercado Pago",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-7 space-y-2.5">
                  <Button variant="outline" size="lg" className="w-full font-semibold" asChild>
                    <Link
                      href="/login/register?activar=pyme&next=/dashboard/mi-plan"
                      data-meta-event="Lead"
                    >
                      Comprar ahora
                    </Link>
                  </Button>
                  <Link
                    href="/claver/claverp/precios"
                    className="block text-center text-xs font-medium text-[var(--muted-foreground)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
                  >
                    Ver tabla completa y add-ons →
                  </Link>
                </div>
              </article>
            </div>

            {/* Franja opcional Puesta en marcha 1 a 1 */}
            <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 sm:flex-row sm:items-center">
              <div>
                <h3 className="font-[var(--font-fraunces)] text-lg font-semibold">
                  ¿Querés que te lo dejemos andando nosotros?
                </h3>
                <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                  Puesta en marcha asistida: {formatArs(setupFeeArs)} pago único + IVA — carga inicial de
                  catálogo, certificado ARCA con tu contador y capacitación 1 a 1.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <PactarImplementacionArca
                  variant="compact"
                  triggerLabel="Pedir puesta en marcha"
                  pagina="/"
                  defaultArca
                  defaultWhatsapp
                />
                {waSalesUrl ? (
                  <Button variant="outline" size="sm" asChild>
                    <a href={waSalesUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden />
                      WhatsApp ventas
                    </a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => window.dispatchEvent(new Event(INTAKE_BOT_OPEN_EVENT))}
                  >
                    <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden />
                    Dejar consulta acá
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ── Cómo arrancás hoy (3 pasos) + Cierre ── */}
        <section className="border-b border-[var(--border)] py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-center font-[var(--font-fraunces)] text-2xl font-semibold tracking-tight sm:text-3xl">
              Cómo arrancás hoy
            </h2>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {[
                {
                  n: "1",
                  title: "Elegís tu rubro y creás cuenta en 30 s",
                  desc: "Sin tarjeta ni espera comercial. Entrás con tu negocio listo para cargar.",
                },
                {
                  n: "2",
                  title: "Cargás productos o generás tu CSR ARCA en 1 clic",
                  desc: "El CSR en 1 clic. La clave fiscal nivel 3 y el punto de venta los hacés vos o tu contador con esta guía.",
                },
                {
                  n: "3",
                  title: "Activás tu suscripción en ARS desde Mi plan",
                  desc: "Cuando quieras seguís con Mercado Pago mensual o anual con 2 meses gratis.",
                },
              ].map((step) => (
                <div
                  key={step.n}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6"
                >
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                    {step.n}
                  </span>
                  <h3 className="mt-4 text-base font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted-foreground)]">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-12 text-center">
              <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button
                  size="lg"
                  className="h-12 w-full bg-primary px-6 text-base font-semibold text-primary-foreground hover:bg-primary/90 sm:w-auto"
                  asChild
                >
                  <Link href="/login/register?activar=pos.core" data-meta-event="Lead">
                    Empezar 14 días gratis
                    <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" className="h-12 w-full px-6 sm:w-auto" asChild>
                  <Link href="/demo">Probar una demo primero</Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-12 w-full px-6 sm:w-auto border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
                  asChild
                >
                  <a
                    href={buildWhatsappUrl("Hola! Quiero asesoramiento personalizado sobre Claver para mi negocio.")}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-track="WhatsApp Cierre"
                  >
                    <MessageCircle className="mr-2 h-4 w-4" aria-hidden />
                    Hablar por WhatsApp
                  </a>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ── Footer limpio ── */}
      <footer className="bg-[var(--background)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-[var(--muted-foreground)] sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} Claver · Software de gestión para Argentina.</p>
          <div className="flex flex-wrap items-center justify-center gap-5">
            <Link href="/demo" className="underline-offset-2 hover:underline">
              Demos
            </Link>
            <Link href="/tasar" className="underline-offset-2 hover:underline">
              Tasador autos
            </Link>
            <Link href="/calcular-precio" className="underline-offset-2 hover:underline">
              Calculadora precios
            </Link>
            <Link href="/claver/claverp/precios" className="underline-offset-2 hover:underline">
              Precios completos
            </Link>
            <Link href="/claver/apps" className="underline-offset-2 hover:underline">
              Catálogo de apps
            </Link>
            <Link href="/claver/contacto" className="underline-offset-2 hover:underline">
              Contacto
            </Link>
            <Link href="/claver/partners" className="underline-offset-2 hover:underline">
              Partners
            </Link>
            <Link href="/legal/terminos" className="underline-offset-2 hover:underline">
              Términos
            </Link>
            <Link href="/legal/privacidad" className="underline-offset-2 hover:underline">
              Privacidad
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
