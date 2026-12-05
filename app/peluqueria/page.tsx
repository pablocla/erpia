import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, CheckCircle2, MessageSquare, Scissors, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { LandingFChrome, LandingWrap } from "@/components/marketing/landing-f-chrome"
import { LANDING_F_CTA_CLASS } from "@/lib/comercial/landing-f"
import { getSiteUrl } from "@/lib/marketing/landing-seo"

const siteUrl = getSiteUrl()

export const metadata: Metadata = {
  title: "Software para Peluquerías, Barberías y Estética | Claver",
  description:
    "Agenda de turnos online, señas por Mercado Pago, comisiones de estilistas y recordatorios por WhatsApp. Probá gratis sin tarjeta.",
  alternates: { canonical: `${siteUrl}/peluqueria` },
}

export default function PeluqueriaLandingPage() {
  return (
    <LandingFChrome
      homeHref="/software"
      extraFooter={
        <Link href="/demo/peluqueria_barrio" className="underline underline-offset-2">
          Abrir demo de peluquería
        </Link>
      }
    >
      <main className="py-12 sm:py-20">
        <LandingWrap className="max-w-5xl">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mb-3 inline-flex rounded-full bg-[var(--landing-badge-free)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--landing-badge-free-fg)]">
              Peluquería, Barbería y Estética · Sin tarjeta
            </p>
            <h1 className="font-[var(--font-fraunces)] text-3xl font-semibold leading-[1.12] tracking-tight sm:text-5xl">
              Agenda y señas para peluquerías y barberías
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[var(--muted-foreground)] sm:text-lg">
              Turnos online, señas por Mercado Pago para evitar ausencias, comisiones por profesional y
              recordatorios por WhatsApp.
            </p>

            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button size="lg" className={LANDING_F_CTA_CLASS} asChild>
                <Link href="/demo/peluqueria_barrio" data-meta-event="Lead">
                  Probar demo peluquería
                  <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/login/register?activar=niche.peluqueria_barrio" data-meta-event="Lead">
                  Crear mi cuenta
                </Link>
              </Button>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-5 text-xs text-[var(--muted-foreground)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--landing-accent)]" aria-hidden />
                Sin tarjeta para arrancar
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--landing-accent)]" aria-hidden />
                Desde el celular o tablet del salón
              </span>
            </div>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                <Wallet className="h-5 w-5" aria-hidden />
              </div>
              <h2 className="text-base font-semibold">Seña por Mercado Pago</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                Confirmá la reserva con una seña antes del turno para reducir cancelaciones de último minuto.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                <Scissors className="h-5 w-5" aria-hidden />
              </div>
              <h2 className="text-base font-semibold">Comisiones por estilista</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                Registrá qué profesional atendió cada servicio y cerrá el día sin cuentas en cuaderno.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                <MessageSquare className="h-5 w-5" aria-hidden />
              </div>
              <h2 className="text-base font-semibold">Recordatorios por WhatsApp</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                Enviá confirmaciones 24 h antes del turno y reasigná horarios libres al instante.
              </p>
            </div>
          </div>
        </LandingWrap>
      </main>
    </LandingFChrome>
  )
}
