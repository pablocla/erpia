"use client"

import Link from "next/link"
import { ArrowRight, Sparkles } from "lucide-react"
import { useAuthStore } from "@/lib/stores/auth-store"
import { DEMO_ADMIN_EMAIL } from "@/lib/brand"
import { Button } from "@/components/ui/button"

function isDemoUserEmail(email?: string | null): boolean {
  const e = email?.trim().toLowerCase() ?? ""
  if (!e) return false
  if (e === DEMO_ADMIN_EMAIL.toLowerCase()) return true
  return e.startsWith("demo-") && e.endsWith("@claver.com.ar")
}

/**
 * Barra fija de conversión dentro de toda sesión demo.
 * Permite pasar de demo a cuenta real en 1 clic sin tarjeta.
 */
export function DemoConversionBanner({ demoIndustryId }: { demoIndustryId?: string | null }) {
  const user = useAuthStore((s) => s.usuario)
  if (!isDemoUserEmail(user?.email)) return null

  const registerHref = demoIndustryId
    ? `/login/register?rubro=${encodeURIComponent(demoIndustryId)}`
    : "/login/register"

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2 text-xs sm:text-sm">
      <div className="flex items-center gap-2 text-foreground">
        <Sparkles className="h-4 w-4 shrink-0 text-[var(--landing-accent)]" aria-hidden />
        <span>
          Estás probando una <strong>demo con datos de ejemplo</strong>. ¿Te sirve para tu negocio?
        </span>
      </div>
      <Button
        size="sm"
        className="h-8 bg-[var(--landing-cta)] text-xs font-semibold text-[var(--landing-cta-fg)] hover:bg-[var(--landing-cta-hover)]"
        asChild
      >
        <Link href={registerHref} data-meta-event="Lead">
          Crear mi cuenta gratis
          <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
        </Link>
      </Button>
    </div>
  )
}
