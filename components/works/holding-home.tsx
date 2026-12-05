import Link from "next/link"
import { ArrowRight, Blocks, Building2, Cpu, Sun } from "lucide-react"
import { BrandLogo } from "@/components/marketing/brand-logo"
import { Button } from "@/components/ui/button"

const DOORS = [
  {
    href: "/software",
    title: "Software (Soft)",
    tag: "PyMEs y comercios",
    blurb: "Caja, stock, fiado, presupuestos, socios y facturación AFIP. Arrancás sin tarjeta.",
    icon: Cpu,
    cta: "Entrar a Software",
    primary: true,
  },
  {
    href: "/energy",
    title: "Energy",
    tag: "Works · Solar / EPC",
    blurb: "Cotización, ingeniería y ejecución de proyectos solares con partners verificados.",
    icon: Sun,
    cta: "Cotizar Energy",
    primary: false,
  },
  {
    href: "/infra",
    title: "Infra",
    tag: "Works · Obra civil / DC",
    blurb: "Orquestación de infraestructura y obra civil con red de partners técnicos.",
    icon: Building2,
    cta: "Consulta Infra",
    primary: false,
  },
  {
    href: "/blockchain",
    title: "Blockchain",
    tag: "Works · Auditoría",
    blurb: "Auditoría y arquitectura Solidity con partners especializados. Sin custodia.",
    icon: Blocks,
    cta: "Consulta Blockchain",
    primary: false,
  },
] as const

/** Holding home: editorial claro OKLCH, sin gradientes cliché ni mezcla de rubros. */
export function HoldingHome() {
  return (
    <div
      data-page="landing"
      className="min-h-screen overflow-x-hidden bg-[var(--background)] text-[var(--foreground)] antialiased"
    >
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--background)]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Grupo Claver">
            <BrandLogo size="sm" theme="light" variant="group-full" />
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Button asChild variant="ghost" size="sm" className="text-[var(--muted-foreground)]">
              <Link href="/claver/protheus">Protheus</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="text-[var(--muted-foreground)]">
              <Link href="/login">Ingresar</Link>
            </Button>
            <Button
              asChild
              size="sm"
              className="bg-[var(--landing-cta)] font-semibold text-[var(--landing-cta-fg)] hover:bg-[var(--landing-cta-hover)]"
            >
              <Link href="/software" data-meta-event="Lead">
                Probar Software
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <div className="max-w-2xl space-y-4">
          <p className="inline-flex rounded-full bg-[var(--landing-badge-free)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--landing-badge-free-fg)]">
            Grupo Claver · Argentina
          </p>
          <h1 className="font-[var(--font-fraunces)] text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
            Software para operar. Works para orquestar.
          </h1>
          <p className="text-base leading-relaxed text-[var(--muted-foreground)] sm:text-lg">
            Elegí tu unidad: gestión diaria para comercios y servicios, o proyectos de Energy, Infra y
            Blockchain ejecutados con partners.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {DOORS.map((d) => (
            <Link
              key={d.href}
              href={d.href}
              className={`group flex flex-col justify-between rounded-2xl border bg-[var(--card)] p-6 shadow-sm transition-colors hover:border-[var(--foreground)]/30 ${
                d.primary ? "border-[var(--landing-accent)]/40 ring-1 ring-[var(--landing-accent)]/15" : "border-[var(--border)]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                    <d.icon className="h-5 w-5" aria-hidden />
                  </div>
                  <span className="text-xs font-medium text-[var(--muted-foreground)]">{d.tag}</span>
                </div>
                <h2 className="mt-5 font-[var(--font-fraunces)] text-2xl font-semibold tracking-tight">
                  {d.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">{d.blurb}</p>
              </div>
              <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--foreground)]">
                {d.cta}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          ))}
        </div>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-[var(--muted-foreground)] sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} Grupo Claver · República Argentina</p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/demo" className="underline-offset-2 hover:underline">
              Demos por rubro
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
