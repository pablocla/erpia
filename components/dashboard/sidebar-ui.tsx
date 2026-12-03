"use client"

import { Search, LogOut } from "lucide-react"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ClaverIcon } from "@/components/marketing/brand-logo"
import { Store } from "lucide-react"
import type { DashboardBranding } from "@/lib/brand"

export function SidebarSearch({
  value,
  onChange,
  className,
}: {
  value: string
  onChange: (v: string) => void
  className?: string
}) {
  return (
    <div className={cn("px-3 pb-2", className)}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/70 pointer-events-none" />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Buscar"
          className="sidebar-search h-9 pl-9 text-[13px] rounded-md border border-border bg-transparent shadow-none focus-visible: focus-visible: placeholder:text-muted-foreground/60"
        />
      </div>
    </div>
  )
}

export function SidebarBrand({
  branding,
  logoUrl,
  compact,
}: {
  branding: DashboardBranding
  logoUrl: string | null
  compact?: boolean
}) {
  const isGrow = branding.productLine === "clavergrow"

  if (compact) {
    return (
      <div className="flex justify-center py-1">
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={branding.title}
            className="h-8 w-8 rounded-md object-cover shrink-0"
          />
        ) : isGrow ? (
          <div className="h-8 w-8 flex items-center justify-center shrink-0">
            <ClaverIcon size={24} theme="light" />
          </div>
        ) : (
          <div className="h-8 w-8 flex items-center justify-center shrink-0">
            <Store className="h-5 w-5 text-foreground" />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-3 min-w-0">
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={branding.title}
          className="h-8 w-8 rounded-md object-cover shrink-0"
        />
      ) : isGrow ? (
        <div className="h-8 w-8 flex items-center justify-center shrink-0">
          <ClaverIcon size={26} theme="light" />
        </div>
      ) : (
        <div className="h-8 w-8 flex items-center justify-center shrink-0">
          <Store className="h-5 w-5 text-foreground" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h2
          className="text-[15px] font-semibold truncate leading-tight tracking-tight text-foreground"
        >
          {branding.title}
        </h2>
        <p className="text-[11px] text-muted-foreground leading-snug mt-0.5 truncate">
          {branding.showLiveIndicator ? (
            branding.liveLabel
          ) : (
            branding.subtitle
          )}
        </p>
      </div>
    </div>
  )
}

export function SidebarUserFooter({
  nombre,
  email,
  onLogout,
}: {
  nombre?: string | null
  email?: string | null
  onLogout: () => void
}) {
  const initial = (nombre?.trim()?.[0] ?? email?.trim()?.[0] ?? "U").toUpperCase()

  return (
    <div className="sidebar-user-footer p-3">
      <div className="flex items-center gap-2.5 p-2 mb-1">
        <div className="h-8 w-8 rounded-md bg-muted flex items-center justify-center text-xs font-semibold text-foreground shrink-0">
          {initial}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium truncate leading-tight">{nombre ?? "Usuario"}</p>
          <p className="text-[11px] text-muted-foreground truncate">{email ?? "—"}</p>
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-start gap-2 text-muted-foreground h-8 text-[13px] rounded-md hover:bg-sidebar-accent"
        onClick={onLogout}
      >
        <LogOut className="h-3.5 w-3.5" />
        Cerrar sesión
      </Button>
    </div>
  )
}