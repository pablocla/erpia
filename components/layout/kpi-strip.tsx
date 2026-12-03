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
}

interface KpiStripProps {
  items: KpiItem[]
  columns?: 2 | 3 | 4
  className?: string
}

/** Una sola tira con divisores: un marco para todo el grupo, no una Card por número. */
export function KpiStrip({ items, columns = 3, className }: KpiStripProps) {
  const grid =
    columns === 2
      ? "grid-cols-2"
      : columns === 4
        ? "grid-cols-2 lg:grid-cols-4"
        : "grid-cols-2 sm:grid-cols-3"

  return (
    <div className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}>
      <div className={cn("-mt-px -ml-px grid", grid)}>
        {items.map((item) => {
          const Icon = item.icon
          return (
            <div key={item.label} className="border-t border-l border-border px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs text-muted-foreground">{item.label}</p>
                {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />}
              </div>
              <p className="kpi-number mt-1 text-2xl font-semibold tracking-tight">{item.value}</p>
              {(item.hint || item.trend !== undefined) && (
                <div className="mt-1 flex items-center gap-2">
                  {item.hint && <p className="text-xs text-muted-foreground">{item.hint}</p>}
                  {item.trend !== undefined && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-0.5 text-xs",
                        item.trend >= 0 ? "text-[var(--status-success)]" : "text-[var(--status-error)]",
                      )}
                    >
                      {item.trend >= 0 ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3" />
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
    </div>
  )
}
