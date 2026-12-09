"use client"

import type { ElementType, ReactNode } from "react"
import { cn } from "@/lib/utils"
import { ArrowDownRight, ArrowUpRight } from "lucide-react"

export interface KpiItem {
  label: string
  value: ReactNode
  hint?: string
  icon?: ElementType
  iconClassName?: string
  trend?: number
  tone?: "default" | "neutral" | "success" | "warning" | "error"
}

const VALUE_TONE_CLASS: Record<NonNullable<KpiItem["tone"]>, string> = {
  default: "text-foreground",
  neutral: "text-foreground",
  success: "text-[var(--status-success-foreground)]",
  warning: "text-[var(--status-warning-foreground)]",
  error: "text-[var(--status-error-foreground)]",
}

interface KpiStripProps {
  items: KpiItem[]
  columns?: 2 | 3 | 4
  className?: string
}

/** Grid de KPI cards separadas con hairline, sombra sutil y footer comparativo. */
export function KpiStrip({ items, columns = 3, className }: KpiStripProps) {
  const grid =
    columns === 2
      ? "grid-cols-2"
      : columns === 4
        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
        : "grid-cols-1 sm:grid-cols-3"

  return (
    <div className={cn("grid gap-4", grid, className)}>
      {items.map((item) => {
        const Icon = item.icon
        const hasFooter = Boolean(item.hint) || item.trend !== undefined
        return (
          <div
            key={item.label}
            className="flex flex-col justify-between overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-soft)]"
          >
            <div className="p-5 pb-4">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                {Icon && <Icon className={cn("h-4 w-4 shrink-0 text-muted-foreground/80", item.iconClassName)} />}
                <span className="truncate">{item.label}</span>
              </div>
              <p
                className={cn(
                  "kpi-number mt-2.5 text-2xl font-bold tracking-tight",
                  VALUE_TONE_CLASS[item.tone ?? "default"],
                )}
              >
                {item.value}
              </p>
            </div>
            {hasFooter && (
              <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-muted/35 px-5 py-2.5 text-xs">
                <p className="truncate text-muted-foreground">{item.hint ?? "Comparativa"}</p>
                {item.trend !== undefined && (
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-0.5 font-semibold tabular-nums",
                      item.trend >= 0 ? "text-[var(--status-success-foreground)]" : "text-[var(--status-error-foreground)]",
                    )}
                  >
                    {item.trend >= 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    )}
                    {Math.abs(item.trend)}%
                  </span>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
