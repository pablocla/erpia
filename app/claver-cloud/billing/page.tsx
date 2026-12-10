"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  Building2,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  RefreshCw,
  Search,
  Users,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { cloudAuthHeaders } from "@/lib/claver-cloud/auth-headers"
import { TENANT_PLAN_LIMITS, type TenantPlanId } from "@/lib/ops/tenant-plan-limits"
import type { TenantBillingCategory } from "@/lib/ops/tenant-classification"

type BillingRow = {
  empresaId: number
  nombre: string
  email: string | null
  cuit: string
  rubro: string
  createdAt: string
  plan: TenantPlanId
  mrrSkusArs: number
  mrrPlanArs: number
  mrrTotalArs: number
  mrrRealArs: number
  skusActivos: number
  limiteSkus: number
  opsSuperAdmin: boolean
  mpSubscriptionId: string | null
  mpSubscriptionStatus: string | null
  mpEstadoLabel: string
  trialExpiresAt: string | null
  trialActivo: boolean
  esDemo: boolean
  esReal: boolean
  esPagoReal: boolean
  categoria: TenantBillingCategory
  pagosMpCount: number
  ultimoPagoMp: {
    fecha: string
    montoArs: number
    periodo: string | null
    estado: string
  } | null
}

type MpPaymentRecord = {
  id: string
  empresaId: number
  empresaNombre: string
  email: string | null
  fecha: string
  montoArs: number
  periodo: string | null
  estado: string
  mpSubscriptionId: string | null
  origen: "comprobante_suscripcion" | "mp_ultimo_pago"
}

type FleetBilling = {
  planes: typeof TENANT_PLAN_LIMITS
  rows: BillingRow[]
  pagosRecientesMp: MpPaymentRecord[]
  totales: {
    tenants: number
    mrrTotalArs: number
    mrrRealArs: number
    mrrTeoricoFlotaArs: number
    conSuperAdmin: number
    realesTotal: number
    realesPagosMp: number
    realesPagosManual: number
    realesPagosTotal: number
    realesMpPendiente: number
    realesEnTrial: number
    realesSinPago: number
    demosAuto: number
  }
}

type TabFilter = "reales" | "pagos" | "trials" | "demos"

const fmt = (n: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n)

const fmtFecha = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  })

const planColor: Record<TenantPlanId, string> = {
  Starter: "bg-slate-500/10 text-slate-300 border-slate-500/30",
  Pro: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  Enterprise: "bg-violet-500/10 text-violet-400 border-violet-500/30",
}

function categoryBadgeClass(cat: TenantBillingCategory): string {
  switch (cat) {
    case "pago_mp":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
    case "pago_manual":
      return "border-blue-500/40 bg-blue-500/15 text-blue-400"
    case "mp_pendiente_o_fallido":
      return "border-amber-500/40 bg-amber-500/15 text-amber-400"
    case "trial_activo":
      return "border-violet-500/40 bg-violet-500/15 text-violet-400"
    case "demo_auto":
      return "border-muted bg-muted/40 text-muted-foreground"
    default:
      return "border-border text-muted-foreground"
  }
}

function categoryLabel(cat: TenantBillingCategory): string {
  switch (cat) {
    case "pago_mp":
      return "Pagando MP"
    case "pago_manual":
      return "Pago registrado"
    case "mp_pendiente_o_fallido":
      return "MP pendiente / baja"
    case "trial_activo":
      return "En trial"
    case "demo_auto":
      return "Demo automática"
    default:
      return "Sin pago"
  }
}

function ClaverCloudBillingContent() {
  const searchParams = useSearchParams()
  const initialTabParam = searchParams.get("tab")
  const initialTab: TabFilter =
    initialTabParam === "pagos" ||
    initialTabParam === "trials" ||
    initialTabParam === "demos" ||
    initialTabParam === "reales"
      ? initialTabParam
      : "reales"

  const [tab, setTab] = useState<TabFilter>(initialTab)
  const [search, setSearch] = useState("")
  const [data, setData] = useState<FleetBilling | null>(null)
  const [loading, setLoading] = useState(false)

  const cargar = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/claver/billing", { headers: cloudAuthHeaders() })
      if (res.ok) setData(await res.json())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void cargar()
  }, [])

  const filteredRows = useMemo(() => {
    if (!data) return []
    const q = search.trim().toLowerCase()
    return data.rows.filter((r) => {
      if (tab === "reales" && !r.esReal) return false
      if (tab === "pagos" && !r.esPagoReal) return false
      if (tab === "trials" && !(r.esReal && !r.esPagoReal)) return false
      if (tab === "demos" && !r.esDemo) return false
      if (!q) return true
      return (
        r.nombre.toLowerCase().includes(q) ||
        (r.email ?? "").toLowerCase().includes(q) ||
        r.cuit.toLowerCase().includes(q) ||
        String(r.empresaId) === q
      )
    })
  }, [data, tab, search])

  if (!data) {
    return (
      <p className="text-sm text-muted-foreground p-6">
        {loading ? "Cargando clientes reales, demos y pagos Mercado Pago…" : "Sin datos"}
      </p>
    )
  }

  const sinPagoReales =
    data.totales.realesEnTrial + data.totales.realesMpPendiente + data.totales.realesSinPago

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-primary mb-1">
            <CreditCard className="h-5 w-5" />
            <span className="text-sm font-medium">Billing comercial · Mercado Pago</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Clientes reales vs demos y cobros MP</h1>
          <p className="text-muted-foreground mt-1">
            Separa tus clientes reales activos y pagos confirmados de Mercado Pago de las demos automáticas del sitio
          </p>
        </div>
        <Button variant="outline" onClick={() => void cargar()} disabled={loading}>
          <RefreshCw className={cn("h-4 w-4 mr-2", loading && "animate-spin")} />
          Actualizar
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">MRR real cobrado</p>
            <p className="text-2xl font-bold text-emerald-400">{fmt(data.totales.mrrRealArs)}</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              Solo clientes pagos (sin demos ni trials gratis)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Pagando por Mercado Pago</p>
            <p className="text-2xl font-bold">{data.totales.realesPagosMp}</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              + {data.totales.realesPagosManual} con pago registrado · {data.pagosRecientesMp.length} cobro(s)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Reales sin pago aún</p>
            <p className="text-2xl font-bold">{sinPagoReales}</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              {data.totales.realesEnTrial} en trial · {data.totales.realesMpPendiente} MP pendiente/baja
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Demos automáticas</p>
            <p className="text-2xl font-bold text-muted-foreground">{data.totales.demosAuto}</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              Aisladas · no suman al MRR ni a clientes pagos
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={tab === "reales" ? "default" : "outline"}
                onClick={() => setTab("reales")}
              >
                <Building2 className="h-3.5 w-3.5 mr-1.5" />
                Clientes reales ({data.totales.realesTotal})
              </Button>
              <Button
                size="sm"
                variant={tab === "pagos" ? "default" : "outline"}
                onClick={() => setTab("pagos")}
              >
                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-emerald-400" />
                Pagos activos ({data.totales.realesPagosTotal})
              </Button>
              <Button
                size="sm"
                variant={tab === "trials" ? "default" : "outline"}
                onClick={() => setTab("trials")}
              >
                <Users className="h-3.5 w-3.5 mr-1.5" />
                Trials / Sin MP ({sinPagoReales})
              </Button>
              <Button
                size="sm"
                variant={tab === "demos" ? "default" : "outline"}
                onClick={() => setTab("demos")}
              >
                <FlaskConical className="h-3.5 w-3.5 mr-1.5" />
                Demos automáticas ({data.totales.demosAuto})
              </Button>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar nombre, email, CUIT o ID…"
                className="pl-8 h-8 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2">Empresa / Tenant</th>
                  <th className="px-4 py-2">Tipo</th>
                  <th className="px-4 py-2">Plan</th>
                  <th className="px-4 py-2">Estado Mercado Pago</th>
                  <th className="px-4 py-2">Último cobro</th>
                  <th className="px-4 py-2 text-right">MRR real</th>
                  <th className="px-4 py-2 text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                      {tab === "pagos"
                        ? "Todavía no tenés clientes reales con pago confirmado o suscripción MP autorizada."
                        : "Sin registros que coincidan con este filtro."}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => (
                    <tr key={r.empresaId} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="px-4 py-2.5">
                        <p className="font-medium">{r.nombre}</p>
                        <p className="text-xs text-muted-foreground">
                          #{r.empresaId} · {r.email ?? "Sin email"} · Alta {fmtFecha(r.createdAt)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          CUIT {r.cuit} · {r.rubro}
                        </p>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="outline" className={categoryBadgeClass(r.categoria)}>
                          {categoryLabel(r.categoria)}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="outline" className={planColor[r.plan]}>
                          {r.plan}
                        </Badge>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {r.skusActivos}/{r.limiteSkus} SKUs
                        </p>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="text-xs font-medium">{r.mpEstadoLabel}</p>
                        {r.mpSubscriptionId ? (
                          <p className="text-[11px] text-muted-foreground font-mono">
                            Sub: {r.mpSubscriptionId.slice(0, 16)}
                          </p>
                        ) : (
                          <p className="text-[11px] text-muted-foreground">Sin preapproval ID</p>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {r.ultimoPagoMp ? (
                          <>
                            <p className="font-medium">{fmt(r.ultimoPagoMp.montoArs)}</p>
                            <p className="text-muted-foreground">
                              {fmtFecha(r.ultimoPagoMp.fecha)} · {r.ultimoPagoMp.estado}
                            </p>
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        <p className={cn("font-semibold", r.mrrRealArs > 0 ? "text-emerald-400" : "text-muted-foreground")}>
                          {fmt(r.mrrRealArs)}
                        </p>
                        {!r.esPagoReal && r.esReal && (
                          <p className="text-[11px] text-muted-foreground">
                            Potencial {fmt(r.mrrTotalArs)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button size="sm" variant="outline" asChild>
                          <Link href={`/claver-cloud/tenants/${r.empresaId}`}>Panel</Link>
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-emerald-400" />
            Listado de cobros y comprobantes de Mercado Pago
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2">Fecha</th>
                  <th className="px-4 py-2">Cliente</th>
                  <th className="px-4 py-2">Período</th>
                  <th className="px-4 py-2">Suscripción MP</th>
                  <th className="px-4 py-2">Estado</th>
                  <th className="px-4 py-2 text-right">Monto</th>
                </tr>
              </thead>
              <tbody>
                {data.pagosRecientesMp.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      Aún no se registraron cobros o webhooks de suscripción en Mercado Pago.
                    </td>
                  </tr>
                ) : (
                  data.pagosRecientesMp.map((p) => (
                    <tr key={p.id} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="px-4 py-2 text-xs tabular-nums">{fmtFecha(p.fecha)}</td>
                      <td className="px-4 py-2">
                        <Link
                          href={`/claver-cloud/tenants/${p.empresaId}`}
                          className="font-medium hover:text-primary"
                        >
                          {p.empresaNombre}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          #{p.empresaId} · {p.email ?? "Sin email"}
                        </p>
                      </td>
                      <td className="px-4 py-2 text-xs">{p.periodo ?? "Suscripción MP"}</td>
                      <td className="px-4 py-2 text-xs font-mono text-muted-foreground">
                        {p.mpSubscriptionId ?? "—"}
                      </td>
                      <td className="px-4 py-2">
                        <Badge variant="outline" className="text-xs">
                          {p.estado}
                        </Badge>
                      </td>
                      <td className="px-4 py-2 text-right font-semibold tabular-nums text-emerald-400">
                        {fmt(p.montoArs)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default function ClaverCloudBillingPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground p-6">Cargando billing…</p>}>
      <ClaverCloudBillingContent />
    </Suspense>
  )
}
