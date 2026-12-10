"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard,
  DollarSign,
  Eye,
  ClipboardList,
  LogOut,
  Map,
  MousePointerClick,
  Plus,
  PlusSquare,
  Server,
  Shield,
  Store,
  Target,
  TrendingUp,
  UserPlus,
  Users,
  Terminal,
  RefreshCw,
  LogIn,
  Rocket
} from "lucide-react"
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { LiveDeploymentStatusBar } from "@/components/claver-cloud/live-deployment-status"
import { PreAdsChecklistCard } from "@/components/claver-cloud/pre-ads-checklist-card"
import { CustomerLifecyclePipeline } from "@/components/claver-cloud/customer-lifecycle-pipeline"
import { useAuthStore } from "@/lib/stores"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { CeoMissionPanel } from "@/components/claver-cloud/ceo-mission-panel"
import { CloudPageHeader } from "@/components/claver-cloud/cloud-page-header"
import { cloudAuthHeaders } from "@/lib/claver-cloud/auth-headers"
import {
  PIPELINE_ETAPA_LABELS,
  PIPELINE_ETAPAS,
  type PipelineEtapa,
} from "@/lib/ops/comercial-pipeline-catalog"
import { cn } from "@/lib/utils"

type CommandCenterData = {
  generadoAt: string
  operador: string
  scope: string
  kpis: {
    mrrTotalArs: number
    tenants: number
    entornosEnError: number
    slaVencidos: number
    mttrHoras: number
    readinessPromedio: number
    listosGoLive: number
    tareasMarketplace: number
    implementacionActivos: number
    implementacionAtrasados: number
    pipelineActivos: number
    valorPipelineArs: number
    clientesPagos: number
    realesTotal?: number
    demosAuto?: number
    realesPagosMp?: number
    leadsCerradosCrm?: number
    leadsEnTrial: number
    visitasSemana: number
    altasEnTrial: number
    registrosWeb7d: number
    demosRubro7d: number
    trialsPorVencer: number
    consultasWeb7d: number
    upgradesArcaPendientes?: number
  }
  mando: Parameters<typeof CeoMissionPanel>[0]["mando"]
  comercial: {
    resumen: {
      activos: number
      valorPipelineArs: number
      porEtapa: Record<string, { count: number; valor: number }>
      proximasAcciones: {
        id: number
        nombre: string
        negocio: string | null
        etapa: string
        proximaAccion: string | null
        proximaFecha: string | null
      }[]
    }
    leads: {
      id: number
      nombre: string
      negocio: string | null
      telefono: string | null
      etapa: PipelineEtapa
      valorEstimado: number | null
      proximaAccion: string | null
      proximaFecha: string | null
      localidad: string | null
      empresaId: number | null
    }[]
    upgradesArca?: {
      id: number
      nombre: string
      negocio: string | null
      email: string | null
      telefono: string | null
      proximaFecha: string | null
      proximaAccion: string | null
      empresaId: number | null
      empresaNombre: string | null
    }[]
    consultasWeb: {
      id: number
      nombre: string
      email: string | null
      telefono: string | null
      negocio: string | null
      rubro: string | null
      etapa: PipelineEtapa
      proximaAccion: string | null
      createdAt: string
      notas: string | null
    }[]
  }
  operaciones: {
    ordenesRecientes: {
      id: number
      razonSocial: string
      estado: string
      createdAt: string
      empresaId?: number
    }[]
    tenantsEnRiesgo: {
      id: number
      nombre: string
      entornosError: number
      tareasPendientes: number
      listoGoLive: boolean
      readinessScore: number
    }[]
    clientesPagosDetalle?: {
      empresaId: number
      nombre: string
      email: string | null
      plan: string
      mrrRealArs: number
      mpSubscriptionStatus: string | null
      mpSubscriptionId: string | null
      mpEstadoLabel: string
      ultimoPagoMp: {
        fecha: string
        montoArs: number
        periodo: string | null
        estado: string
      } | null
    }[]
    mpPendientesCount?: number
    implementacion: {
      activos: number
      atrasados: number
      avancePromedio: number
    }
    altasRecientes: {
      empresaId: number
      nombre: string
      origenLabel: string
      diasDesdeAlta: number
      trialDiasRestantes: number | null
      trialVencido: boolean
      skusActivos: number
      mrrArs: number
      esDemoCompartida: boolean
    }[]
  }
  trafico?: {
    resumen: {
      days: number
      visitorsToday: number
      visitorsPeriod: number
      visitorsPrev: number
      visitorsChangePct: number | null
      pageviewsPeriod: number
      clicksPeriod: number
      bounceRate: number
      avgDurationSec: number
    }
    topPages: { path: string; views: number; uniqueVisitors: number }[]
    topClicks: { label: string; path: string; href: string | null; clicks: number }[]
    topExitPages: { path: string; exits: number; exitPct: number; bounceExits: number }[]
    topSources: { source: string; sessions: number; pct: number }[]
    recentSessions: {
      sessionId: string
      startedAt: string
      lastSeenAt: string
      source: string
      entryPath: string
      exitPath: string
      steps: string[]
      clicks: string[]
      durationSec: number
      bounced: boolean
      isLoggedIn: boolean
    }[]
  } | null
  alertChannels?: {
    telegramConfigured: boolean
    emailConfigured: boolean
    targetEmail: string
    visitAlertsEnabled: boolean
    anyConfigured: boolean
  }
  recursos: { titulo: string; href: string; descripcion: string }[]
}

const fmt = (n: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n)

const fmtFecha = (iso: string) =>
  new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit" }).format(new Date(iso))

const etapaColor: Record<PipelineEtapa, string> = {
  prospecto: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  visita: "bg-blue-500/15 text-blue-300 border-blue-500/30",
  trial: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  cerrado: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  provisionado: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  descartado: "bg-red-500/10 text-red-300/70 border-red-500/20",
}

const quickActions = [
  { href: "/claver-cloud/tenants", label: "Flota de tenants", icon: Building2, primary: true },
  { href: "/claver-cloud/registros", label: "Registros web y trials", icon: UserPlus, primary: true },
  { href: "/claver-cloud/comercial", label: "Pipeline ventas", icon: Users, primary: true },
  { href: "/claver-cloud/go-live", label: "Go-Live PRD", icon: Rocket, primary: true },
  { href: "/claver-cloud/comercial/upgrades-arca", label: "Certificados ARCA", icon: Calendar, primary: true },
  { href: "/claver-cloud/comercial/relevamientos", label: "Relevamiento visita", icon: ClipboardList },
  { href: "/claver-cloud/comercial/campo", label: "Mapa y hoja de ruta", icon: Map },
  { href: "/claver-cloud/provisioning/new", label: "Nueva organización", icon: PlusSquare },
  { href: "/claver-cloud/platform-health", label: "Salud y seguridad", icon: Shield },
  { href: "/claver-cloud/billing", label: "Facturación MRR", icon: CreditCard },
  { href: "/claver-cloud/implementation", label: "Implementación", icon: Target },
  { href: "/claver-cloud/superadmin", label: "Super Admin", icon: Shield },
]

const KANBAN_ETAPAS: PipelineEtapa[] = ["prospecto", "visita", "trial", "cerrado"]

export function CommandCenterDashboard() {
  const [data, setData] = useState<CommandCenterData | null>(null)
  const [loading, setLoading] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [testingAlert, setTestingAlert] = useState(false)
  const [testAlertFeedback, setTestAlertFeedback] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [provisioningLead, setProvisioningLead] = useState<{ id: number; targetEtapa: PipelineEtapa } | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    nombre: "",
    negocio: "",
    telefono: "",
    localidad: "",
    valorEstimado: "",
    proximaAccion: "",
    notas: "",
  })

  const cargar = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/claver/command-center", { headers: cloudAuthHeaders() })
      if (res.ok) setData(await res.json())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  async function crearLead() {
    if (!form.nombre.trim()) return
    setSaving(true)
    try {
      const res = await fetch("/api/claver/comercial/leads", {
        method: "POST",
        headers: cloudAuthHeaders(true),
        body: JSON.stringify({
          nombre: form.nombre,
          negocio: form.negocio || undefined,
          telefono: form.telefono || undefined,
          localidad: form.localidad || undefined,
          valorEstimado: form.valorEstimado ? Number(form.valorEstimado) : undefined,
          proximaAccion: form.proximaAccion || undefined,
          notas: form.notas || undefined,
        }),
      })
      if (res.ok) {
        setDialogOpen(false)
        setForm({ nombre: "", negocio: "", telefono: "", localidad: "", valorEstimado: "", proximaAccion: "", notas: "" })
        await cargar()
      }
    } finally {
      setSaving(false)
    }
  }

  async function moverEtapa(leadId: number, etapa: PipelineEtapa) {
    if (etapa === "trial" || etapa === "cerrado") {
      const lead = data?.comercial.leads.find((l) => l.id === leadId)
      if (lead && !lead.empresaId) {
        setProvisioningLead({ id: leadId, targetEtapa: etapa })
        return
      }
    }

    const res = await fetch(`/api/claver/comercial/leads/${leadId}`, {
      method: "PATCH",
      headers: cloudAuthHeaders(true),
      body: JSON.stringify({ etapa }),
    })
    if (res.ok) await cargar()
  }

  async function confirmarProvisioning() {
    if (!provisioningLead) return
    setSaving(true)
    try {
      const res = await fetch(`/api/claver/comercial/leads/${provisioningLead.id}`, {
        method: "PATCH",
        headers: cloudAuthHeaders(true),
        body: JSON.stringify({ 
          etapa: provisioningLead.targetEtapa, 
          provision: true // Señal para el backend
        }),
      })
      if (res.ok) {
        setProvisioningLead(null)
        await cargar()
      }
    } finally {
      setSaving(false)
    }
  }

  async function accionarTenantRiesgo(id: number, accion: string) {
    try {
      await fetch(`/api/claver/tenants/${id}/ops`, {
        method: "POST",
        headers: cloudAuthHeaders(true),
        body: JSON.stringify({ action: accion }),
      })
    } finally {
      await cargar()
    }
  }

  async function enviarAlertaPrueba() {
    setTestingAlert(true)
    setTestAlertFeedback(null)
    try {
      const res = await fetch("/api/claver/alerts/test", {
        method: "POST",
        headers: cloudAuthHeaders(),
      })
      const json = await res.json().catch(() => ({}))
      if (json.ok) {
        const canales = [
          json.result?.telegram ? "Telegram" : null,
          json.result?.email ? "Email" : null,
        ]
          .filter(Boolean)
          .join(" y ")
        setTestAlertFeedback(`Alerta de prueba enviada por ${canales || "canal configurado"}.`)
      } else {
        setTestAlertFeedback(
          "Sin canales configurados aún en Vercel: agregá TELEGRAM_BOT_TOKEN + TELEGRAM_OWNER_CHAT_ID (gratis) o RESEND_API_KEY.",
        )
      }
    } catch {
      setTestAlertFeedback("No se pudo enviar la alerta de prueba.")
    } finally {
      setTestingAlert(false)
    }
  }

  async function impersonarTenant(empresaId: number, targetPath = "/dashboard") {
    try {
      const analystToken = localStorage.getItem("token")
      const analystUser = useAuthStore.getState().user
      if (analystToken) sessionStorage.setItem("claver_analyst_token", analystToken)
      if (analystUser) sessionStorage.setItem("claver_analyst_user", JSON.stringify(analystUser))

      const res = await fetch(`/api/claver/tenants/${empresaId}/impersonate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...cloudAuthHeaders() },
        body: JSON.stringify({ targetPath }),
      })
      if (!res.ok) {
        alert("No se pudo iniciar sesión en ese tenant.")
        return
      }
      const session = await res.json()
      useAuthStore.getState().login(session.token, {
        id: String(analystUser?.id ?? "0"),
        email: analystUser?.email ?? "",
        nombre: `Analista → ${session.empresa.nombre}`,
        rol: "administrador",
        empresaId: session.empresa.id,
        empresaNombre: session.empresa.nombre,
      })
      window.location.href = session.redirectUrl || targetPath
    } catch {
      alert("Error al conectar con la sesión del tenant")
    }
  }

  if (!data && loading) {
    return <p className="text-sm text-muted-foreground p-6">Cargando centro de mando…</p>
  }

  if (!data) {
    return (
      <div className="p-6 space-y-3">
        <p className="text-sm text-muted-foreground">No se pudo cargar el centro de mando.</p>
        <Button variant="outline" size="sm" onClick={() => void cargar()}>
          Reintentar
        </Button>
      </div>
    )
  }

  const { kpis, mando, comercial, operaciones, trafico, alertChannels } = data
  const upgradesArca = comercial.upgradesArca ?? []
  const upgradesCount = kpis.upgradesArcaPendientes ?? upgradesArca.length
  const traficoResumen = trafico?.resumen ?? {
    days: 7,
    visitorsToday: 0,
    visitorsPeriod: 0,
    visitorsPrev: 0,
    visitorsChangePct: null,
    pageviewsPeriod: 0,
    clicksPeriod: 0,
    bounceRate: 0,
    avgDurationSec: 0,
  }

  return (
    <div className="space-y-6">
      {upgradesCount > 0 && (
        <Link
          href="/claver-cloud/comercial/upgrades-arca"
          className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 hover:bg-amber-500/15 transition"
        >
          <Calendar className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-100">
              {upgradesCount} cliente{upgradesCount === 1 ? "" : "s"} quiere{upgradesCount === 1 ? "" : "n"} upgrade y sacar certificado ARCA
            </p>
            <p className="text-xs text-amber-200/80 mt-0.5">
              {upgradesArca[0]?.proximaFecha
                ? `Próximo turno: ${fmtFecha(upgradesArca[0].proximaFecha)} · ${upgradesArca[0].empresaNombre || upgradesArca[0].negocio || upgradesArca[0].nombre}`
                : "Abrí la bandeja tipo Calendly para tomar el turno."}
            </p>
          </div>
          <span className="text-xs text-amber-200 shrink-0 self-center">Ver pendientes →</span>
        </Link>
      )}
      <CloudPageHeader
        icon={TrendingUp}
        eyebrow="Claver Cloud"
        title="Pulso real de visitas y cobros"
        description="Cuánta gente entra al sitio, qué botones clickea, dónde se va y qué clientes reales pagan por Mercado Pago."
        badge="En vivo"
        onRefresh={cargar}
        loading={loading}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/claver-cloud/billing">
                <CreditCard className="h-4 w-4 mr-1.5" />
                Billing y MP
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/claver-cloud/registros">
                <UserPlus className="h-4 w-4 mr-1.5" />
                Registros reales
              </Link>
            </Button>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="bg-violet-600 hover:bg-violet-500">
                  <Plus className="h-4 w-4 mr-1.5" />
                  Nuevo prospecto
                </Button>
              </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Agregar prospecto</DialogTitle>
              </DialogHeader>
              <div className="grid gap-3 py-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="nombre">Nombre / contacto *</Label>
                  <Input id="nombre" value={form.nombre} onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="negocio">Comercio / razón social</Label>
                  <Input id="negocio" value={form.negocio} onChange={(e) => setForm((f) => ({ ...f, negocio: e.target.value }))} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="telefono">Teléfono</Label>
                    <Input id="telefono" value={form.telefono} onChange={(e) => setForm((f) => ({ ...f, telefono: e.target.value }))} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="localidad">Localidad</Label>
                    <Input id="localidad" value={form.localidad} onChange={(e) => setForm((f) => ({ ...f, localidad: e.target.value }))} />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="valor">Valor estimado (ARS/mes)</Label>
                  <Input id="valor" type="number" value={form.valorEstimado} onChange={(e) => setForm((f) => ({ ...f, valorEstimado: e.target.value }))} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="accion">Próxima acción</Label>
                  <Input id="accion" placeholder="Ej: visitar martes 10hs" value={form.proximaAccion} onChange={(e) => setForm((f) => ({ ...f, proximaAccion: e.target.value }))} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="notas">Notas</Label>
                  <Textarea id="notas" rows={2} value={form.notas} onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))} />
                </div>
              </div>
              <DialogFooter>
                <Button onClick={() => void crearLead()} disabled={saving || !form.nombre.trim()}>
                  {saving ? "Guardando…" : "Guardar prospecto"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          </div>
        }
      />

      {/* 1. 4 KPIs esenciales de la portada */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-violet-500/30 bg-violet-500/5">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Visitantes reales (7d)</CardTitle>
            <Eye className="h-4 w-4 text-violet-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{traficoResumen.visitorsPeriod}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Hoy: <span className="text-foreground font-medium">{traficoResumen.visitorsToday}</span> · {traficoResumen.pageviewsPeriod} vistas · Rebote {traficoResumen.bounceRate}%
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Clicks en botones (7d)</CardTitle>
            <MousePointerClick className="h-4 w-4 text-blue-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{traficoResumen.clicksPeriod}</div>
            <p className="text-xs text-muted-foreground mt-1 truncate">
              {trafico?.topClicks?.[0]
                ? `Top: "${trafico.topClicks[0].label}" (${trafico.topClicks[0].clicks})`
                : `Estadía prom: ${traficoResumen.avgDurationSec}s`}
            </p>
          </CardContent>
        </Card>

        <Link href="/claver-cloud/billing?tab=pagos" className="block">
          <Card className="h-full border-emerald-500/30 bg-emerald-500/5 hover:border-emerald-500/50 transition-colors">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Clientes pagos (MP)</CardTitle>
              <CreditCard className="h-4 w-4 text-emerald-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-400 tabular-nums">
                {kpis.clientesPagos}{" "}
                <span className="text-sm font-normal text-muted-foreground">({fmt(kpis.mrrTotalArs)})</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {kpis.realesPagosMp ?? 0} por Mercado Pago
                {(kpis.leadsCerradosCrm ?? 0) > 0 && kpis.clientesPagos === 0
                  ? ` · ${kpis.leadsCerradosCrm} lead CRM sin cobro`
                  : ""}
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/claver-cloud/registros" className="block">
          <Card className="h-full hover:border-primary/40 transition-colors">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Negocios reales vs demos</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums">{kpis.realesTotal ?? kpis.tenants}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {kpis.demosAuto ?? 0} demos auto separadas · {kpis.registrosWeb7d} altas 7d
              </p>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* 2. Qué miran · Qué clickean · Dónde se van */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center justify-between">
              <span>Dónde entran (Top páginas)</span>
              <span className="text-xs font-normal text-muted-foreground">Últimos 7 días</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(trafico?.topSources ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1.5 pb-1 border-b border-border/50">
                {(trafico?.topSources ?? []).map((s) => (
                  <Badge key={s.source} variant="secondary" className="text-[11px]">
                    {s.source}: {s.sessions} ({s.pct}%)
                  </Badge>
                ))}
              </div>
            )}
            {(trafico?.topPages ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin visitas registradas aún.</p>
            ) : (
              <div className="space-y-1.5">
                {(trafico?.topPages ?? []).map((p) => (
                  <div key={p.path} className="flex items-center justify-between text-xs py-1 border-b border-border/40 last:border-0 gap-2">
                    <span className="font-mono truncate">{p.path}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      <strong className="text-foreground">{p.uniqueVisitors}</strong> pers · {p.views}v
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <MousePointerClick className="h-4 w-4 text-blue-400" />
              Qué botones / links clickean
            </CardTitle>
          </CardHeader>
          <CardContent>
            {(trafico?.topClicks ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Todavía no hay clicks acumulados (el tracker de clicks empezó a registrar con este deploy).
              </p>
            ) : (
              <div className="space-y-1.5">
                {(trafico?.topClicks ?? []).map((c, idx) => (
                  <div key={`${c.path}-${c.label}-${idx}`} className="flex items-center justify-between text-xs py-1 border-b border-border/40 last:border-0 gap-2">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{c.label}</p>
                      <p className="text-[11px] text-muted-foreground font-mono truncate">{c.path}</p>
                    </div>
                    <Badge variant="outline" className="shrink-0 tabular-nums">
                      {c.clicks}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <LogOut className="h-4 w-4 text-amber-400" />
              Dónde se van (páginas de salida)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {(trafico?.topExitPages ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin salidas registradas en los últimos 7 días.</p>
            ) : (
              <div className="space-y-1.5">
                {(trafico?.topExitPages ?? []).map((ex) => (
                  <div key={ex.path} className="flex items-center justify-between text-xs py-1 border-b border-border/40 last:border-0 gap-2">
                    <div className="min-w-0">
                      <p className="font-mono truncate">{ex.path}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {ex.bounceExits} rebotes directos (1 sola página)
                      </p>
                    </div>
                    <span className="shrink-0 tabular-nums text-amber-400 font-medium">
                      {ex.exits} ({ex.exitPct}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 3. Recorrido de los últimos visitantes */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Últimos visitantes reales (recorrido paso a paso)</CardTitle>
            <span className="text-xs text-muted-foreground">Excluye bots y navegación en /claver-cloud</span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2">Hora</th>
                  <th className="px-4 py-2">Origen</th>
                  <th className="px-4 py-2">Recorrido</th>
                  <th className="px-4 py-2">Clicks</th>
                  <th className="px-4 py-2">Salió en</th>
                  <th className="px-4 py-2 text-right">Estadía</th>
                </tr>
              </thead>
              <tbody>
                {(trafico?.recentSessions ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                      Sin sesiones de visitantes registradas en los últimos 7 días.
                    </td>
                  </tr>
                ) : (
                  (trafico?.recentSessions ?? []).map((s) => (
                    <tr key={s.sessionId} className="border-b last:border-0 hover:bg-muted/20 text-xs">
                      <td className="px-4 py-2 whitespace-nowrap text-muted-foreground tabular-nums">
                        {new Date(s.lastSeenAt).toLocaleString("es-AR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap">
                        <Badge variant="outline" className="text-[10px]">
                          {s.source}
                        </Badge>
                      </td>
                      <td className="px-4 py-2 font-mono max-w-[280px] truncate" title={s.steps.join(" → ")}>
                        {s.steps.join(" → ")}
                      </td>
                      <td className="px-4 py-2 max-w-[200px] truncate text-muted-foreground" title={s.clicks.join(", ")}>
                        {s.clicks.length > 0 ? s.clicks.join(" · ") : "—"}
                      </td>
                      <td className="px-4 py-2 font-mono text-amber-400 whitespace-nowrap">
                        {s.exitPath}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">
                        {s.bounced ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Rebote
                          </Badge>
                        ) : s.durationSec > 0 ? (
                          `${s.durationSec}s`
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* 4. Alertas en tiempo real (Telegram + Email) */}
      <Card className="border-blue-500/30 bg-blue-500/5">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Bell className="h-4 w-4 text-blue-400" />
              Alertas instantáneas al celular (Telegram / Email)
            </CardTitle>
            <Button
              size="sm"
              variant="outline"
              disabled={testingAlert}
              onClick={() => void enviarAlertaPrueba()}
            >
              {testingAlert ? "Enviando…" : "Enviar alerta de prueba"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={
                alertChannels?.telegramConfigured
                  ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10"
                  : "text-muted-foreground"
              }
            >
              Telegram: {alertChannels?.telegramConfigured ? "Activo" : "Falta configurar"}
            </Badge>
            <Badge
              variant="outline"
              className={
                alertChannels?.emailConfigured
                  ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10"
                  : "text-muted-foreground"
              }
            >
              Email ({alertChannels?.targetEmail ?? "pabloclavero03@gmail.com"}):{" "}
              {alertChannels?.emailConfigured ? "Activo" : "Falta configurar"}
            </Badge>
            <span className="text-muted-foreground">
              Dispara al instante en: <b>nueva visita real</b>, <b>nuevo registro web</b> e <b>inicio de pago Mercado Pago</b>.
            </span>
          </div>
          {!alertChannels?.anyConfigured && (
            <p className="text-muted-foreground">
              Para recibir aviso gratis en el celular en 2 minutos: en Vercel → Settings → Environment Variables cargá{" "}
              <code className="text-foreground">TELEGRAM_BOT_TOKEN</code> y{" "}
              <code className="text-foreground">TELEGRAM_OWNER_CHAT_ID</code> (o{" "}
              <code className="text-foreground">RESEND_API_KEY</code> para email).
            </p>
          )}
          {testAlertFeedback && (
            <p className="text-sm font-medium text-blue-300 pt-1">{testAlertFeedback}</p>
          )}
        </CardContent>
      </Card>

      {/* 5. Clientes reales pagando MP (siempre visible en portada) */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-emerald-500" />
            Clientes reales pagando y estado Mercado Pago
          </h2>
          <Link
            href="/claver-cloud/billing?tab=pagos"
            className="text-xs text-emerald-400 hover:underline inline-flex items-center gap-1"
          >
            Ver billing, MP y demos separadas <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <Card>
          <CardContent className="p-0">
            {(operaciones.clientesPagosDetalle ?? []).length === 0 ? (
              <div className="px-4 py-5 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
                <span>
                  Todavía no hay clientes con suscripción autorizada en Mercado Pago ni pago confirmado
                  {(operaciones.mpPendientesCount ?? 0) > 0
                    ? ` (${operaciones.mpPendientesCount} con suscripción MP pendiente/pausada)`
                    : "."}
                </span>
                <Button size="sm" variant="outline" asChild>
                  <Link href="/claver-cloud/billing">Abrir Billing y pagos MP</Link>
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                      <th className="px-4 py-2">Cliente real</th>
                      <th className="px-4 py-2">Plan</th>
                      <th className="px-4 py-2">Mercado Pago</th>
                      <th className="px-4 py-2">Último pago</th>
                      <th className="px-4 py-2 text-right">MRR real</th>
                      <th className="px-4 py-2 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(operaciones.clientesPagosDetalle ?? []).map((c) => (
                      <tr key={c.empresaId} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/claver-cloud/tenants/${c.empresaId}`}
                            className="font-medium hover:text-emerald-400 transition-colors"
                          >
                            {c.nombre}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            #{c.empresaId} · {c.email ?? "Sin email"}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant="outline">{c.plan}</Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge className="bg-emerald-600/20 text-emerald-400 border-emerald-500/30">
                            {c.mpEstadoLabel}
                          </Badge>
                          {c.mpSubscriptionId && (
                            <p className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                              {c.mpSubscriptionId.slice(0, 14)}…
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-xs">
                          {c.ultimoPagoMp ? (
                            <>
                              <p className="font-medium">{fmt(c.ultimoPagoMp.montoArs)}</p>
                              <p className="text-muted-foreground">
                                {new Date(c.ultimoPagoMp.fecha).toLocaleDateString("es-AR")}
                              </p>
                            </>
                          ) : (
                            <span className="text-muted-foreground">Sin comprobante</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                          {fmt(c.mrrRealArs)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Button size="sm" variant="outline" asChild className="h-7 text-xs">
                            <Link href={`/claver-cloud/tenants/${c.empresaId}`}>Panel</Link>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Toggle para panel operativo completo (CRM, roadmap, deploy, entorno) */}
      <div className="pt-2 border-t border-border/60">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full justify-between"
        >
          <span>
            {showAdvanced
              ? "Ocultar panel operativo completo (CRM, roadmap, despliegues y entorno)"
              : "Ver panel operativo completo (CRM, roadmap, despliegues, entornos y altas)"}
          </span>
          {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </Button>
      </div>

      {showAdvanced && (
        <div className="space-y-8">
      {/* Estado de Despliegue & Producción en vivo */}
      <LiveDeploymentStatusBar onRefresh={cargar} />
      <PreAdsChecklistCard />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <Card className="xl:col-span-2 border-violet-500/30 bg-violet-500/5">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">MRR plataforma</CardTitle>
            <DollarSign className="h-4 w-4 text-violet-400" />
          </CardHeader>
          <CardContent>
            <div className="flex items-end justify-between">
              <div>
                <div className="text-2xl font-bold">{fmt(kpis.mrrTotalArs)}</div>
                <p className="text-xs text-muted-foreground">{kpis.realesTotal ?? kpis.tenants} tenants reales</p>
              </div>
              <div className="h-[40px] w-[100px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[
                    { m: "Ene", val: kpis.mrrTotalArs * 0.7 },
                    { m: "Feb", val: kpis.mrrTotalArs * 0.75 },
                    { m: "Mar", val: kpis.mrrTotalArs * 0.8 },
                    { m: "Abr", val: kpis.mrrTotalArs * 0.85 },
                    { m: "May", val: kpis.mrrTotalArs * 0.9 },
                    { m: "Jun", val: kpis.mrrTotalArs },
                  ]}>
                    <Tooltip cursor={{fill: 'transparent'}} contentStyle={{backgroundColor: '#1e1e1e', border: 'none', borderRadius: '4px', fontSize: '10px'}} />
                    <Bar dataKey="val" fill="#8b5cf6" radius={[2,2,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pipeline</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.pipelineActivos}</div>
            <p className="text-xs text-muted-foreground">{fmt(kpis.valorPipelineArs)} potencial</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Entornos error</CardTitle>
            <Server className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-500">{kpis.entornosEnError}</div>
            <p className="text-xs text-muted-foreground">SLA vencidos: {kpis.slaVencidos}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Go-live</CardTitle>
            <Activity className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.listosGoLive}/{kpis.tenants}</div>
            <p className="text-xs text-muted-foreground">Readiness {kpis.readinessPromedio}%</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Implementación</CardTitle>
            <Target className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.implementacionActivos}</div>
            <p className="text-xs text-muted-foreground">
              {kpis.implementacionAtrasados > 0 ? (
                <span className="text-amber-500">{kpis.implementacionAtrasados} atrasados</span>
              ) : (
                "En curso"
              )}
            </p>
          </CardContent>
        </Card>
        <Card className={cn(kpis.trialsPorVencer > 0 && "border-amber-500/40")}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Altas web 7d</CardTitle>
            <UserPlus className="h-4 w-4 text-violet-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.registrosWeb7d}</div>
            <p className="text-xs text-muted-foreground">
              {kpis.altasEnTrial} en trial · {kpis.demosRubro7d} demos rubro
              {kpis.trialsPorVencer > 0 && (
                <span className="text-amber-500"> · {kpis.trialsPorVencer} vencen ≤3d</span>
              )}
            </p>
          </CardContent>
        </Card>
        <Card className={cn(kpis.consultasWeb7d > 0 && "border-blue-500/40")}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Funnel digital 7d</CardTitle>
            <Calendar className="h-4 w-4 text-blue-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-400">{kpis.consultasWeb7d}</div>
            <p className="text-xs text-muted-foreground">Consultas + trials + demos rubro</p>
          </CardContent>
        </Card>
      </div>

      <CeoMissionPanel mando={mando} onRefresh={cargar} />

      {/* Ciclo de vida del cliente interactivo */}
      <CustomerLifecyclePipeline onRefresh={cargar} />

      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-violet-400" />
            Altas y trials en vivo
          </h2>
          <Link
            href="/claver-cloud/registros"
            className="text-xs text-violet-400 hover:underline inline-flex items-center gap-1"
          >
            Ver flota completa <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2">Tenant</th>
                    <th className="px-4 py-2">Origen</th>
                    <th className="px-4 py-2">Activo</th>
                    <th className="px-4 py-2">Trial</th>
                    <th className="px-4 py-2">SKUs</th>
                    <th className="px-4 py-2 text-right">MRR</th>
                    <th className="px-4 py-2 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {operaciones.altasRecientes.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                        Sin altas recientes en tu alcance
                      </td>
                    </tr>
                  ) : (
                    operaciones.altasRecientes.map((a) => (
                      <tr key={a.empresaId} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/claver-cloud/tenants/${a.empresaId}`}
                            className="font-medium hover:text-violet-400 transition-colors"
                          >
                            {a.nombre}
                          </Link>
                          <p className="text-xs text-muted-foreground">#{a.empresaId}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant="secondary" className="text-[10px]">
                            {a.origenLabel}
                          </Badge>
                          {a.esDemoCompartida && (
                            <p className="text-[10px] text-muted-foreground mt-0.5">demo compartida</p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">{a.diasDesdeAlta}d</td>
                        <td className="px-4 py-2.5">
                          {a.trialDiasRestantes != null ? (
                            <Badge className="bg-emerald-600 text-[10px]">{a.trialDiasRestantes}d</Badge>
                          ) : a.trialVencido ? (
                            <Badge variant="destructive" className="text-[10px]">
                              Vencido
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">{a.skusActivos}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{fmt(a.mrrArs)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-6 text-[10px] px-2 bg-violet-500/15 text-violet-300 hover:bg-violet-500/25 font-medium"
                            onClick={() => void impersonarTenant(a.empresaId)}
                          >
                            <LogIn className="h-3 w-3 mr-1" />
                            Entrar ERP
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
      </div>

      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Target className="h-5 w-5 text-blue-400" />
            Consultas web recientes
          </h2>
          <Link
            href="/claver-cloud/comercial"
            className="text-xs text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            Pipeline completo <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <Card className="mb-8">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2">Contacto</th>
                    <th className="px-4 py-2">Email / tel</th>
                    <th className="px-4 py-2">Rubro</th>
                    <th className="px-4 py-2">Acción</th>
                    <th className="px-4 py-2">Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {comercial.consultasWeb.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        Sin consultas desde el sitio — compartí{" "}
                        <Link href="/claver/contacto" className="text-blue-400 hover:underline">
                          /claver/contacto
                        </Link>
                      </td>
                    </tr>
                  ) : (
                    comercial.consultasWeb.map((c) => (
                      <tr key={c.id} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-2.5">
                          <p className="font-medium">{c.nombre}</p>
                          {c.negocio && <p className="text-xs text-muted-foreground">{c.negocio}</p>}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">
                          {c.email && <p>{c.email}</p>}
                          {c.telefono && <p>{c.telefono}</p>}
                        </td>
                        <td className="px-4 py-2.5 text-xs">{c.rubro ?? "—"}</td>
                        <td className="px-4 py-2.5 text-xs text-amber-400/90 max-w-[200px] truncate">
                          {c.proximaAccion ?? "—"}
                        </td>
                        <td className="px-4 py-2.5 text-xs tabular-nums text-muted-foreground">
                          {fmtFecha(c.createdAt)}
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

      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Pipeline comercial</h2>
          <p className="text-xs text-muted-foreground">Visitas, trials y cierres — sin CRM externo</p>
        </div>
        <div className="grid gap-3 lg:grid-cols-4">
          {KANBAN_ETAPAS.map((etapa) => {
            const leadsEtapa = comercial.leads.filter((l) => l.etapa === etapa)
            const resumen = comercial.resumen.porEtapa[etapa]
            return (
              <div key={etapa} className="rounded-lg border bg-card/50 p-3 min-h-[200px]">
                <div className="flex items-center justify-between mb-3">
                  <Badge variant="outline" className={cn("text-xs", etapaColor[etapa])}>
                    {PIPELINE_ETAPA_LABELS[etapa]}
                  </Badge>
                  <span className="text-xs text-muted-foreground">{resumen?.count ?? leadsEtapa.length}</span>
                </div>
                <div className="space-y-2">
                  {leadsEtapa.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">Vacío</p>
                  ) : (
                    leadsEtapa.map((lead) => (
                      <div key={lead.id} className="rounded-md border p-2.5 text-sm space-y-1.5 bg-background/60">
                        <p className="font-medium leading-tight">{lead.nombre}</p>
                        {lead.negocio && <p className="text-xs text-muted-foreground">{lead.negocio}</p>}
                        {lead.valorEstimado != null && (
                          <p className="text-xs text-violet-400">{fmt(lead.valorEstimado)}/mes</p>
                        )}
                        {lead.proximaAccion && (
                          <p className="text-xs flex items-center gap-1 text-amber-400/90">
                            <Calendar className="h-3 w-3" />
                            {lead.proximaAccion}
                            {lead.proximaFecha && ` · ${fmtFecha(lead.proximaFecha)}`}
                          </p>
                        )}
                        {lead.empresaId && (
                          <Link
                            href={`/claver-cloud/tenants/${lead.empresaId}`}
                            className="text-xs text-violet-400 hover:underline inline-flex items-center gap-1"
                          >
                            <Building2 className="h-3 w-3" />
                            Tenant #{lead.empresaId}
                          </Link>
                        )}
                        <Select
                          value={lead.etapa}
                          onValueChange={(v) => void moverEtapa(lead.id, v as PipelineEtapa)}
                        >
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PIPELINE_ETAPAS.filter((e) => e !== "descartado").map((e) => (
                              <SelectItem key={e} value={e} className="text-xs">
                                {PIPELINE_ETAPA_LABELS[e]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              Próximas acciones
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {comercial.resumen.proximasAcciones.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin follow-ups programados.</p>
            ) : (
              comercial.resumen.proximasAcciones.map((a) => (
                <div key={a.id} className="text-sm border-b border-border/50 pb-2 last:border-0">
                  <p className="font-medium">{a.nombre}</p>
                  <p className="text-xs text-muted-foreground">{a.proximaAccion}</p>
                  {a.proximaFecha && (
                    <p className="text-xs text-violet-400 mt-0.5">{fmtFecha(a.proximaFecha)}</p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <PlusSquare className="h-4 w-4" />
              Provisioning reciente
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {operaciones.ordenesRecientes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin órdenes aún.</p>
            ) : (
              operaciones.ordenesRecientes.map((o) => (
                <div key={o.id} className="flex items-center justify-between text-sm py-1 gap-2">
                  {o.empresaId ? (
                    <Link
                      href={`/claver-cloud/tenants/${o.empresaId}`}
                      className="truncate hover:text-violet-400 transition-colors"
                    >
                      {o.razonSocial}
                    </Link>
                  ) : (
                    <span className="truncate">{o.razonSocial}</span>
                  )}
                  <Badge variant="outline" className="text-xs shrink-0">
                    {o.estado}
                  </Badge>
                </div>
              ))
            )}
            <Link href="/claver-cloud/provisioning" className="text-xs text-violet-400 hover:underline inline-flex items-center gap-1 mt-2">
              Ver todas <ArrowRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Tenants en riesgo
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {operaciones.tenantsEnRiesgo.length === 0 ? (
              <p className="text-sm text-muted-foreground">Flota estable.</p>
            ) : (
              operaciones.tenantsEnRiesgo.map((t) => (
                <div key={t.id} className="flex flex-col gap-1 py-2 border-b border-border/50 last:border-0">
                  <div className="flex items-center justify-between">
                    <Link
                      href={`/claver-cloud/tenants/${t.id}`}
                      className="text-sm font-medium hover:text-violet-400 transition-colors truncate"
                    >
                      {t.nombre}
                    </Link>
                    <span className="text-xs text-muted-foreground shrink-0 ml-2">
                      {t.entornosError > 0 && `${t.entornosError} err`}
                      {t.tareasPendientes > 0 && ` · ${t.tareasPendientes} tareas`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-6 text-[10px] px-2 bg-violet-500/15 text-violet-300 hover:bg-violet-500/25 font-medium"
                      onClick={() => void impersonarTenant(t.id)}
                    >
                      <LogIn className="h-3 w-3 mr-1" /> Entrar ERP
                    </Button>
                    <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 text-amber-500 hover:text-amber-600" onClick={() => accionarTenantRiesgo(t.id, "diagnosticar")}>
                      <Terminal className="h-3 w-3 mr-1" /> Diagnosticar
                    </Button>
                    <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 text-red-500 hover:text-red-600" onClick={() => accionarTenantRiesgo(t.id, "reiniciar_opo")}>
                      <RefreshCw className="h-3 w-3 mr-1" /> Reiniciar OPO
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div>
        <h2 className="text-lg font-semibold mb-4">Accesos rápidos</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickActions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className={cn(
                "group flex items-start gap-3 rounded-lg border p-4 transition",
                action.primary
                  ? "border-violet-500/50 bg-violet-500/10 hover:bg-violet-500/15"
                  : "hover:border-violet-500/40 hover:bg-violet-500/5",
              )}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-400 group-hover:bg-violet-500/20">
                <action.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="font-medium">{action.label}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <BookOpen className="h-5 w-5" />
          Recursos para vender y operar
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {data.recursos.map((r) => (
            <Link
              key={r.href}
              href={r.href}
              className="rounded-lg border p-4 hover:border-violet-500/40 hover:bg-violet-500/5 transition group"
            >
              <p className="font-medium group-hover:text-violet-300">{r.titulo}</p>
              <p className="text-xs text-muted-foreground mt-1">{r.descripcion}</p>
            </Link>
          ))}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Operando como <span className="text-foreground">{data.operador}</span> · alcance {data.scope} · actualizado{" "}
        {new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" }).format(new Date(data.generadoAt))}
      </p>
        </div>
      )}

      {/* Modal de Provisioning Automático */}
      <Dialog open={!!provisioningLead} onOpenChange={(open) => !open && setProvisioningLead(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Provisionar Entorno Cloud?</DialogTitle>
          </DialogHeader>
          <div className="py-4 text-sm text-slate-600 dark:text-slate-300">
            Estás moviendo un prospecto a una etapa de prueba o cierre, pero <strong>aún no tiene un entorno (tenant) creado.</strong>
            <br/><br/>
            ¿Deseas crear la organización automáticamente y activar el OPO (Open Protocol Ontology) para comenzar la integración?
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setProvisioningLead(null)}>Cancelar</Button>
            <Button onClick={confirmarProvisioning} disabled={saving} className="bg-violet-600 hover:bg-violet-500">
              {saving ? "Provisionando..." : "Crear Tenant Ahora"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}