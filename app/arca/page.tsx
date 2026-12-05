import type { Metadata } from "next"
import Link from "next/link"
import { Receipt, ShieldCheck, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { LandingFChrome, LandingWrap } from "@/components/marketing/landing-f-chrome"
import { PactarImplementacionArca } from "@/components/comercial/pactar-implementacion-arca"
import { LANDING_F_CTA_CLASS } from "@/lib/comercial/landing-f"
import { getSiteUrl } from "@/lib/marketing/landing-seo"

const siteUrl = getSiteUrl()

export const metadata: Metadata = {
  title: "Facturación Electrónica ARCA / AFIP 1-Clic | Claver",
  description:
    "Emití Facturas A, B y C oficiales de ARCA/AFIP al instante en PDF con QR fiscal sin entrar a la página oficial. Integración directa para comercios, profesionales y empresas.",
  alternates: { canonical: `${siteUrl}/arca` },
}

export default function ArcaLandingPage() {
  return (
    <LandingFChrome
      homeHref="/software"
      extraFooter={
        <Link href="/software" className="underline underline-offset-2">
          Ver soluciones Claver Software
        </Link>
      }
    >
      <main className="py-12 sm:py-20">
        <LandingWrap className="max-w-5xl">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mb-3 inline-flex rounded-full bg-[var(--landing-badge-free)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--landing-badge-free-fg)]">
              Módulo Fiscal ARCA / AFIP · Argentina
            </p>
            <h1 className="font-[var(--font-fraunces)] text-3xl font-semibold leading-[1.12] tracking-tight sm:text-5xl">
              Facturación ARCA / AFIP oficial en 1 clic.
              <span className="block text-[var(--landing-accent)]">Sin entrar a la web del organismo.</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[var(--muted-foreground)] sm:text-lg">
              Conexión directa por Web Services (WSFE + contingencia CAEA). Emití Facturas A, B, C, Notas de
              Crédito y Débito en PDF con QR fiscal listas para enviar o imprimir.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-3">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                <Zap className="h-5 w-5" aria-hidden />
              </div>
              <h2 className="text-base font-semibold">Emisión directa con CAE</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                Obtené el CAE y el QR fiscal directo desde tu caja o celular sin duplicar carga.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                <Receipt className="h-5 w-5" aria-hidden />
              </div>
              <h2 className="text-base font-semibold">Facturas A, B, C y MiPyME</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                Soporte para Monotributistas, Responsables Inscriptos, Notas de Crédito y Exportación.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--landing-accent)]">
                <ShieldCheck className="h-5 w-5" aria-hidden />
              </div>
              <h2 className="text-base font-semibold">Contingencia CAEA</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
                Certificados independientes por CUIT y soporte CAEA para no frenar ventas si cae el servicio.
              </p>
            </div>
          </div>

          <div className="mt-12 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center sm:p-10">
            <h2 className="font-[var(--font-fraunces)] text-2xl font-semibold sm:text-3xl">
              ¿Querés que configuremos tu certificado ARCA?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-[var(--muted-foreground)]">
              Nuestro equipo te acompaña en la delegación de certificados digitales, alta de punto de venta y
              primera factura con CAE.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <PactarImplementacionArca
                triggerLabel="Solicitar implementación ARCA"
                triggerClassName={LANDING_F_CTA_CLASS}
                variant="landing"
                pagina="/arca"
              />
              <Button variant="outline" size="lg" asChild>
                <Link href="/login" data-meta-event="Lead">
                  Ingresar a mi cuenta
                </Link>
              </Button>
            </div>
          </div>
        </LandingWrap>
      </main>
    </LandingFChrome>
  )
}
