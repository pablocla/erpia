"use client"

import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

interface PageToolbarProps {
  children?: ReactNode
  actions?: ReactNode
  left?: ReactNode
  right?: ReactNode
  className?: string
}

export function PageToolbar({ children, actions, left, right, className }: PageToolbarProps) {
  const leftSlot = children ?? left
  const rightSlot = actions ?? right
  if (!leftSlot && !rightSlot) return null

  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between py-1",
        className,
      )}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2 sm:gap-3 min-w-0 w-full">{leftSlot}</div>
      {rightSlot && (
        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none [&>a]:flex-1 sm:[&>a]:flex-none">
          {rightSlot}
        </div>
      )}
    </div>
  )
}