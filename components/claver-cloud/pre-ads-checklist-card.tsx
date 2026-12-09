"use client"

import { useCallback, useEffect, useState } from "react"
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cloudAuthHeaders } from "@/lib/claver-cloud/auth-headers"

interface PreAdsItem {
  key: string
  label: string
  ok: boolean
  detail: string
}

export function PreAdsChecklistCard() {
  const [items, setItems] = useState<PreAdsItem[] | null>(null)
  const [preAdsReady, setPreAdsReady] = useState<boolean>(false)
  const [loading, setLoading] = useState<boolean>(true)

  const cargar = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/go-live/status", { headers: cloudAuthHeaders() })
      if (!res.ok) return
      const json = (await res.json()) as {
        preAdsReady?: boolean
        preAdsChecklist?: PreAdsItem[]
      }
      if (Array.isArray(json.preAdsChecklist)) {
        setItems(json.preAdsChecklist)
        setPreAdsReady(Boolean(json.preAdsReady))
      }
    } catch {
      /* noop */
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  if (!items) return null

  const faltantes = items.filter((i) => !i.ok).length

  return (
    <Card className={preAdsReady ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5"}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <div className="flex items-center gap-2.5">
          <CardTitle className="text-sm font-semibold">Checklist pre-pauta (5 variables críticas)</CardTitle>
          <Badge
            variant="outline"
            className={
              preAdsReady
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-amber-500/40 bg-amber-500/15 text-amber-300"
            }
          >
            {preAdsReady ? "Listo para pauta" : `Faltan ${faltantes}`}
          </Badge>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void cargar()} disabled={loading} className="h-7 px-2">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {items.map((item) => (
            <div
              key={item.key}
              className="flex items-start gap-2 rounded-lg border border-border/60 bg-background/60 p-2.5 text-xs"
            >
              {item.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              )}
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold truncate">{item.key}</p>
                <p className="text-[11px] text-muted-foreground leading-snug">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
