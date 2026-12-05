"use client"

import { useState } from "react"
import Link from "next/link"
import {
  ArrowRight,
  ClipboardList,
  CreditCard,
  Dumbbell,
  Receipt,
  ShieldCheck,
  Smartphone,
  Store,
  Menu,
  X,
} from "lucide-react"
import { BrandLogo } from "@/components/marketing/brand-logo"
import { PactarImplementacionArca } from "@/components/comercial/pactar-implementacion-arca"
import { Button } from "@/components/ui/button"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { LANDING_F_CTA_CLASS } from "@/lib/comercial/landing-f"

/**
 * Landing Soft Tier A — Editorial claro OKLCH (alineada 100% con /f, /f/servicios, /erp y /demo).
 * Tres puertas independientes sin mezclar promesas entre rubros.
 */
export function LandingHomePuertas() {
  const [navOpen, setNavOpen] = useState(false)

  return (
    <div
      data-page="landing"
      className="min-h-screen overflow-x-hidden bg-[var(--background)] text-[var(--foreground)] antialiased"
    >
      {/* ── Header unificado ── */}
      <header className="sticky top-0 z-50 border-b border-[var(--border)] bg-[var(--background)]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Claver, inicio">
              <BrandLogo size="sm" theme="light" variant="group-full" />
            </Link>
            <span className="hidden rounded-full bg-[var(--landing-badge-free)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--landing-badge-free-fg)] md:inline-flex">
              Argentina
            </span>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[var(--muted-foreground)] md:flex">
            <a href="#soluciones" className="transition hover:text-[var(--foreground)]">
              Soluciones
            </a>
            <a href="#como-funciona" className="transition hover:text-[var(--foreground)]">
              Cómo funciona
            </a>
            <a href="#seguridad" className="transition hover:text-[var(--foreground)]">
              AFIP y seguridad
            </a>
            <a href="#faq" className="transition hover:text-[var(--foreground)]">
              Preguntas
            </a>
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <Button variant="ghost" size="lg" className="min-h-11 text-[var(--muted-foreground)]" asChild>
              <Link href="/login">Ya tengo cuenta</Link>
            </Button>
            <Button size="lg" className={LANDING_F_CTA_CLASS} asChild>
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
                href="#soluciones"
                onClick={() => setNavOpen(false)}
                className="min-h-11 rounded-lg px-3 py-2.5 text-sm font-medium"
              >
                Soluciones
              </a>
              <a
                href="#como-funciona"
                onClick={() => setNavOpen(false)}
                className="min-h-11 rounded-lg px-3 py-2.5 text-sm font-medium"
              >
                Cómo funciona
              </a>
              <a
                href="#seguridad"
                onClick={() => setNavOpen(false)}
                className="min-h-11 rounded-lg px-3 py-2.5 text-sm font-medium"
              >
                AFIP y seguridad
              </a>
              <Link
                href="/login"
                onClick={() => setNavOpen(false)}
                className="min-h-11 rounded-lg px-3 py-2.5 text-sm text-[var(--muted-foreground)]"
              >
                Ya tengo cuenta
              </Link>
              <Link
                href="/login/register?activar=pos.core"
                data-meta-event="Lead"
                onClick={() => setNavOpen(false)}
                className="mt-1 min-h-11 rounded-lg bg-[var(--landing-cta)] px-3 py-2.5 text-center text-sm font-semibold text-[var(--landing-cta-fg)]"
              >
                Empezar gratis
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main>
        {/* ── Hero + 3 Puertas sin mezcla de rubros ── */}
        <section className="border-b border-[var(--border)] pt-12 pb-16 sm:pt-16 sm:pb-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="inline-flex rounded-full bg-[var(--landing-badge-free)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--landing-badge-free-fg)]">
                Software para PyMEs de mostrador y servicios · Sin tarjeta
              </p>
              <h1 className="mt-5 font-[var(--font-fraunces)] text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
                Stock, venta y cobro. Sin planilla eterna.
              </h1>
              <p className="mt-4 text-base leading-relaxed text-[var(--muted-foreground)] sm:text-lg">
                Elegí la puerta de tu negocio: ferretería, servicios u oficios, o gimnasio. Solo ves las
                herramientas de tu rubro.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)]">
                <span>Arrancás en 1 minuto</span>
                <span aria-hidden>·</span>
                <span>Sin tarjeta</span>
                <span aria-hidden>·</span>
                <span>En el celu y en la compu</span>
              </div>
            </div>

            <div id="soluciones" className="mt-12 grid gap-5 md:grid-cols-3">
              {/* Puerta 1: Ferretería */}
              <article
                id="puerta-ferreteria"
                className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm transition-colors hover:border-[var(--foreground)]/25"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                      <Store className="h-5 w-5" aria-hidden />
                    </div>
                    <span className="rounded-full bg-[var(--landing-badge-free)] px-2.5 py-0.5 text-xs font-semibold text-[var(--landing-badge-free-fg)]">
                      Ferretería
                    </span>
                  </div>
                  <h2 className="mt-5 font-[var(--font-fraunces)] text-2xl font-semibold">
                    Stock y venta en mostrador
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                    Buscá por código, cobrá rápido y anotá quién te debe en cuenta corriente simple.
                  </p>
                  <p className="mt-4 text-xs text-[var(--muted-foreground)]">
                    Mostrador + stock + cuenta corriente
                  </p>
                </div>
                <Button size="lg" className={`mt-7 w-full ${LANDING_F_CTA_CLASS}`} asChild>
                  <Link href="/demo/ferreteria" data-meta-event="Lead">
                    Probar demo ferretería
                    <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                  </Link>
                </Button>
              </article>

              {/* Puerta 2: Servicios / Oficios */}
              <article
                id="puerta-servicios"
                className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm transition-colors hover:border-[var(--foreground)]/25"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                      <ClipboardList className="h-5 w-5" aria-hidden />
                    </div>
                    <span className="rounded-full bg-[var(--landing-badge-free)] px-2.5 py-0.5 text-xs font-semibold text-[var(--landing-badge-free-fg)]">
                      Oficios y Servicios
                    </span>
                  </div>
                  <h2 className="mt-5 font-[var(--font-fraunces)] text-2xl font-semibold">
                    Presupuesto en 3 opciones y seña
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                    Armá el presupuesto en minutos, mandá el link al cliente y registrá la seña y cobros.
                  </p>
                  <p className="mt-4 text-xs text-[var(--muted-foreground)]">
                    Presupuesto + seña + agenda y saldos
                  </p>
                </div>
                <Button size="lg" className={`mt-7 w-full ${LANDING_F_CTA_CLASS}`} asChild>
                  <Link href="/f/servicios" data-meta-event="Lead">
                    Ver solución oficios
                    <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                  </Link>
                </Button>
              </article>

              {/* Puerta 3: Gimnasio */}
              <article
                id="puerta-gym"
                className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm transition-colors hover:border-[var(--foreground)]/25"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                      <Dumbbell className="h-5 w-5" aria-hidden />
                    </div>
                    <span className="rounded-full bg-[var(--landing-badge-free)] px-2.5 py-0.5 text-xs font-semibold text-[var(--landing-badge-free-fg)]">
                      Gimnasio y Club
                    </span>
                  </div>
                  <h2 className="mt-5 font-[var(--font-fraunces)] text-2xl font-semibold">
                    Socios, cuotas y morosos
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                    Planes claros, semáforo de vencimientos y cobro manual de cuota en caja.
                  </p>
                  <p className="mt-4 text-xs text-[var(--muted-foreground)]">
                    Membresías + morosos · Sin molinete ni CBU
                  </p>
                </div>
                <Button size="lg" className={`mt-7 w-full ${LANDING_F_CTA_CLASS}`} asChild>
                  <Link href="/demo/gimnasio" data-meta-event="Lead">
                    Probar demo gimnasio
                    <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                  </Link>
                </Button>
              </article>
            </div>
          </div>
        </section>

        {/* ── Confianza y operación real ── */}
        <section id="seguridad" className="border-b border-[var(--border)] bg-[var(--card)] py-10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--landing-accent)]" aria-hidden />
                <div>
                  <h3 className="text-sm font-semibold">Datos aislados por empresa</h3>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                    Cada comercio opera en su entorno aislado con respaldo en la nube.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Receipt className="mt-0.5 h-5 w-5 shrink-0 text-[var(--landing-accent)]" aria-hidden />
                <div>
                  <h3 className="text-sm font-semibold">Factura AFIP / ARCA cuando la pedís</h3>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                    Ticket interno desde el día uno; certificado oficial ARCA se pacta cuando lo necesitás.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[var(--landing-accent)]" aria-hidden />
                <div>
                  <h3 className="text-sm font-semibold">Celu, tablet y PC</h3>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                    Sin descargas pesadas ni servidores locales en el negocio.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[var(--landing-accent)]" aria-hidden />
                <div>
                  <h3 className="text-sm font-semibold">WhatsApp y Mercado Pago</h3>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                    Se activan aparte cuando ya estás cobrando y operando.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Cómo funciona en 3 pasos ── */}
        <section id="como-funciona" className="border-b border-[var(--border)] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="font-[var(--font-fraunces)] text-3xl font-semibold sm:text-4xl">
                Cómo empezar en 3 pasos
              </h2>
              <p className="mt-3 text-base text-[var(--muted-foreground)]">
                Sin contratos largos ni implementaciones eternas.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {[
                {
                  n: "1",
                  t: "Elegís tu rubro",
                  d: "Entrás con un panel adaptado a tu actividad, sin módulos que no usás.",
                },
                {
                  n: "2",
                  t: "Operás el mismo día",
                  d: "Cargás productos, socios o tu primer presupuesto desde el celular o la PC.",
                },
                {
                  n: "3",
                  t: "Sumás extras cuando crecés",
                  d: "Agregás 2ª caja, usuarios o facturación AFIP cuando el negocio lo pide.",
                },
              ].map((step) => (
                <div
                  key={step.n}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6"
                >
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--landing-badge-free)] text-sm font-bold text-[var(--landing-badge-free-fg)]">
                    {step.n}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{step.t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">{step.d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Factura ARCA + FAQ ── */}
        <section id="faq" className="border-b border-[var(--border)] py-16 sm:py-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 sm:p-8">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--landing-accent)]">
                Factura electrónica y WhatsApp
              </p>
              <h2 className="mt-2 font-[var(--font-fraunces)] text-2xl font-semibold sm:text-3xl">
                Vendé hoy. El certificado ARCA se pacta después.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--muted-foreground)]">
                El ticket interno es gratis. Cuando necesites emitir Factura A, B o C con CAE, coordinamos el
                certificado con tu contador o quien tenga clave fiscal en ARCA.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <PactarImplementacionArca
                  variant="compact"
                  triggerLabel="Pactar turno ARCA / WhatsApp"
                  pagina="/software"
                  defaultArca
                  defaultWhatsapp
                />
                <Button variant="outline" size="lg" asChild>
                  <Link href="/demo">Ver todas las demos</Link>
                </Button>
              </div>
            </div>

            <div>
              <h2 className="font-[var(--font-fraunces)] text-2xl font-semibold">Preguntas frecuentes</h2>
              <Accordion type="single" collapsible className="mt-3 w-full">
                <AccordionItem value="faq-1">
                  <AccordionTrigger className="text-left text-sm font-medium">
                    ¿Puedo empezar gratis sin poner tarjeta?
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-[var(--muted-foreground)]">
                    Sí. Probás la demo o creás tu cuenta sin tarjeta ni CBU. Solo pagás si activás packs o
                    extras como WhatsApp automático o factura AFIP.
                  </AccordionContent>
                </AccordionItem>
                <AccordionItem value="faq-2">
                  <AccordionTrigger className="text-left text-sm font-medium">
                    ¿Cómo funciona la facturación AFIP / ARCA?
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-[var(--muted-foreground)]">
                    Arrancás con ticket interno ilimitado. Cuando necesitás CAE oficial (A, B o C), cargamos
                    el certificado digital de tu CUIT y facturás directo desde Claver.
                  </AccordionContent>
                </AccordionItem>
                <AccordionItem value="faq-3">
                  <AccordionTrigger className="text-left text-sm font-medium">
                    ¿Mis empleados ven los costos o ganancias?
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-[var(--muted-foreground)]">
                    No. Cada rol (cajero, vendedor, mozo) entra únicamente a su pantalla operativa sin acceso a
                    costos ni configuración del dueño.
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          </div>
        </section>

        {/* ── Cierre ── */}
        <section className="py-16 text-center sm:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <h2 className="font-[var(--font-fraunces)] text-3xl font-semibold sm:text-4xl">
              Ordená tu negocio hoy, sin tarjeta
            </h2>
            <p className="mt-3 text-base text-[var(--muted-foreground)]">
              Probá con datos de ejemplo de tu rubro o creá tu cuenta en 1 minuto.
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button size="lg" className={LANDING_F_CTA_CLASS} asChild>
                <Link href="/login/register?activar=pos.core" data-meta-event="Lead">
                  Empezar gratis
                  <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/claver/apps">Ver catálogo de apps y precios</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-[var(--muted-foreground)] sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} Grupo Claver · Software de gestión para Argentina.</p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/f" className="underline-offset-2 hover:underline">
              Libreta gratis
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
