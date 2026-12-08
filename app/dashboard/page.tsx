"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SkeletonKPI, SkeletonCard } from "@/components/ui/skeleton"
import { MotionCard, MotionList, MotionFadeDown, MotionNumber, ScrollReveal } from "@/components/ui/motion"
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Cell, PieChart, Pie, Legend, ResponsiveContainer,
} from "recharts"
import { ChartContainer } from "@/components/ui/chart"
import {
  DollarSign, TrendingUp, TrendingDown, FileText, ShoppingCart,
  Wallet, AlertTriangle, RefreshCw, ArrowUpRight, ArrowDownRight, Sparkles, Rocket,
  BarChart3, Bot, CheckSquare, Package, Users, Scissors, Truck, CalendarDays,
  ClipboardList, UtensilsCrossed, Shield, Clock, BookOpen, AlertCircle, PlayCircle,
  Lock, CheckCircle2
} from "lucide-react"
import Link from "next/link"
import { getRubroUx, normalizeRubroValue, type Rubro } from "@/lib/onboarding/onboarding-ia"
import { ProductDashboardHome } from "@/components/dashboard/product-dashboard-home"
import { RubroSetupChecklist } from "@/components/onboarding/rubro-setup-checklist"
import { getActiveProductShell } from "@/lib/comercial/product-shell"
import { useAuthStore } from "@/lib/stores/auth-store"
import { useTranslations } from "next-intl"
import { listarVentasSuspendidas } from "@/lib/pos/ventas-suspendidas"
import { PaywallModal } from "@/components/billing/paywall-modal"

interface DashboardStats {
  resumenMes: {
    totalVentas: number
    totalFacturas: number
    totalCompras: number
    ivaDebito: number
    ivaCredito: number
    ivaPagar: number
    variacionVentas: number
  }
  ventasPorMes: { mes: string; ventas: number; facturas: number }[]
  topClientes: { cliente: string; total: number; facturas: number }[]
  alertas: { stockBajo: number; cajaAbierta: boolean }
}

function KPICard({
  titulo,
  valor,
  rawValue,
  subtitulo,
  icon: Icon,
  variacion,
  colorClass = "",
  href,
}: {
  titulo: string
  valor: string
  rawValue?: number
  subtitulo?: string
  icon: React.ElementType
  variacion?: number
  colorClass?: string
  href?: string
}) {
  const card = (
    <div
      className={`group flex h-full flex-col justify-between overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-soft)] transition-all ${
        href ? "cursor-pointer hover:border-foreground/20" : ""
      }`}
    >
      <div className="p-5 pb-4">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground/80" />
          <span className="truncate">{titulo}</span>
        </div>
        <div className={`kpi-number mt-2.5 text-2xl font-bold tracking-tight text-foreground ${colorClass}`}>
          {rawValue !== undefined ? (
            <MotionNumber
              value={rawValue}
              format={(n) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n)}
            />
          ) : (
            valor
          )}
        </div>
      </div>
      {(subtitulo || variacion !== undefined) && (
        <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-muted/35 px-5 py-2.5 text-xs">
          <p className="truncate text-muted-foreground">{subtitulo ?? "Período actual"}</p>
          {variacion !== undefined && (
            <span
              className={`inline-flex shrink-0 items-center gap-0.5 font-semibold tabular-nums ${
                variacion >= 0 ? "text-[var(--status-success-foreground)]" : "text-[var(--status-error-foreground)]"
              }`}
              aria-label={variacion >= 0 ? `Subió ${Math.abs(variacion)} por ciento` : `Bajó ${Math.abs(variacion)} por ciento`}
            >
              {variacion >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
              <span>{Math.abs(variacion)}%</span>
            </span>
          )}
        </div>
      )}
    </div>
  )

  return href ? <Link href={href} className="block h-full">{card}</Link> : card
}

// ─── PENDIENTES HOOK ──────────────────────────────────────────────────────────
function usePendientes(rol: string) {
  const [pendientes, setPendientes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const cargar = useCallback(() => {
    const token = localStorage.getItem("token")
    if (!token) return
    fetch(`/api/pendientes?rol=${rol}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        let list = data.pendientes || []
        
        // Inyectar ventas suspendidas (local) para el cajero
        if (rol === "cajero") {
          try {
            const suspendidas = listarVentasSuspendidas()
            if (suspendidas.length > 0) {
              list = [
                {
                  id: "ventas-suspendidas",
                  tipo: "caja",
                  titulo: `${suspendidas.length} Venta(s) Suspendida(s)`,
                  descripcion: "Tenés carritos en espera. Recuperalos para facturar.",
                  prioridad: "media",
                  href: "/dashboard/pos",
                  accion: "Recuperar",
                  origen: "local",
                },
                ...list,
              ]
            }
          } catch (e) {
            // silencioso
          }
        }
        
        setPendientes(list)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [rol])

  useEffect(() => {
    cargar()
    const interval = setInterval(cargar, 30_000)
    return () => clearInterval(interval)
  }, [cargar])

  return { pendientes, loading, refetch: cargar }
}

// ─── RENDERING DE PENDIENTES COMUNES ─────────────────────────────────────────
function PendientesList({ pendientes, loading }: { pendientes: any[], loading: boolean }) {
  if (loading) {
    return (
      <div className="space-y-2">
        <div className="h-10 bg-muted/50 rounded-lg animate-pulse" />
        <div className="h-10 bg-muted/50 rounded-lg animate-pulse" />
      </div>
    )
  }

  if (pendientes.length === 0) {
    return (
      <div className="text-center py-6 text-xs text-muted-foreground bg-muted/10 rounded-lg border border-dashed">
        Sin alertas ni pendientes para tu rol. ¡Todo al día!
      </div>
    )
  }

  const priColor = {
    bloqueante: "bg-red-500/10 text-red-700 border-red-200 dark:bg-red-950/20 dark:text-red-400 dark:border-red-900/50",
    alta: "bg-orange-500/10 text-orange-700 border-orange-200 dark:bg-orange-950/20 dark:text-orange-400 dark:border-orange-900/50",
    media: "bg-blue-500/10 text-blue-700 border-blue-200 dark:bg-blue-950/20 dark:text-blue-400 dark:border-blue-900/50",
    baja: "bg-muted/10 text-slate-600 border-slate-200 dark:text-slate-400 dark:border-slate-800"
  }

  return (
    <div className="space-y-2">
      {pendientes.map((p) => (
        <div key={p.id} className="flex items-center justify-between p-3 rounded-lg border bg-card/60 backdrop-blur-md">
          <div className="min-w-0 flex-1 mr-3">
            <div className="flex items-center gap-2 mb-0.5">
              <Badge variant="outline" className={`text-[9px] px-1.5 py-0 ${priColor[p.prioridad as keyof typeof priColor] || ""}`}>
                {p.prioridad}
              </Badge>
              <span className="text-xs font-semibold">{p.titulo}</span>
            </div>
            <p className="text-xs text-muted-foreground line-clamp-2">{p.descripcion}</p>
          </div>
          {p.href && (
            <Link href={p.href} className="shrink-0">
              <Button size="sm" variant="outline" className="h-7 text-xs">
                {p.accion ?? "Ir"}
              </Button>
            </Link>
          )}
        </div>
      ))}
    </div>
  )
}

// ─── DASHBOARDS POR ROL ───────────────────────────────────────────────────────

function DashboardCajero({ user, authHeaders }: { user: any; authHeaders: () => HeadersInit }) {
  const { pendientes, loading: loadingPendientes } = usePendientes("cajero")
  const [caja, setCaja] = useState<any>(null)
  const [loadingCaja, setLoadingCaja] = useState(true)

  useEffect(() => {
    fetch("/api/pos/venta", { headers: authHeaders() })
      .then(res => res.json())
      .then(data => setCaja(data))
      .catch(() => {})
      .finally(() => setLoadingCaja(false))
  }, [authHeaders])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Panel de Ventas</h1>
          <p className="text-muted-foreground text-sm mt-1">Cajero: <span className="font-semibold text-foreground">{user?.nombre}</span></p>
        </div>
        <Link href="/dashboard/pos">
          <Button size="lg" className="gap-2 font-bold">
            <PlayCircle className="h-5 w-5" />
            ABRIR POS / FACTURAR
          </Button>
        </Link>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
              Pendientes y Alertas del Turno
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <PendientesList pendientes={pendientes} loading={loadingPendientes} />
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <Wallet className="h-4 w-4 text-muted-foreground" />
              Estado de la Caja
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {loadingCaja ? (
              <div className="h-20 bg-muted/50 rounded-lg animate-pulse" />
            ) : caja?.cajaAbierta ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 p-3 rounded-lg border border-green-200 bg-green-500/10 text-green-700 dark:text-green-400 dark:border-green-900/50">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500"></span>
                  </span>
                  <div>
                    <p className="text-xs font-semibold">Caja Abierta (ID: {caja.cajaId})</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Ventas del día: {caja.ventasHoy}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Link href="/dashboard/pos/cierre" className="flex-1">
                    <Button variant="outline" size="sm" className="w-full text-xs">Arqueo / Cierre Z</Button>
                  </Link>
                  <Link href="/dashboard/caja" className="flex-1">
                    <Button variant="outline" size="sm" className="w-full text-xs">Ver Movimientos</Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-destructive">
                  <Lock className="h-4 w-4 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold">Caja Cerrada</p>
                    <p className="text-[11px] opacity-80 mt-0.5">Abrí el turno antes de vender.</p>
                  </div>
                </div>
                <Link href="/dashboard/caja" className="block">
                  <Button variant="destructive" size="sm" className="w-full text-xs font-semibold">
                    Abrir Caja del Día
                  </Button>
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
            <Rocket className="h-4 w-4 text-muted-foreground" />
            Accesos Rápidos
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <Link href="/dashboard/pos" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Abrir POS</p>
              <p className="text-xs text-muted-foreground mt-1">Terminal de facturación rápida.</p>
            </Link>
            <Link href="/dashboard/pos/cierre" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Cierre de Caja</p>
              <p className="text-xs text-muted-foreground mt-1">Cierre X / Z fiscal del día.</p>
            </Link>
            <Link href="/dashboard/caja" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Movimientos Caja</p>
              <p className="text-xs text-muted-foreground mt-1">Ingresos, egresos y arqueos.</p>
            </Link>
            <Link href="/dashboard/mis-tareas" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Mis Tareas</p>
              <p className="text-xs text-muted-foreground mt-1">Lista de pendientes del cajero.</p>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function DashboardDeposito({ user, authHeaders }: { user: any; authHeaders: () => HeadersInit }) {
  const { pendientes, loading: loadingPendientes } = usePendientes("deposito")
  const [inventario, setInventario] = useState<any>(null)
  const [loadingInv, setLoadingInv] = useState(true)

  useEffect(() => {
    fetch("/api/productos?soloActivos=true&limit=5", { headers: authHeaders() })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          const criticos = data.filter(p => Number(p.stock) <= Number(p.stockMinimo ?? 5))
          setInventario({ stockCriticos: criticos.length, criticos })
        }
      })
      .catch(() => {})
      .finally(() => setLoadingInv(false))
  }, [authHeaders])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Panel de Depósito y Logística</h1>
          <p className="text-muted-foreground text-sm mt-1">Operario: <span className="font-semibold text-foreground">{user?.nombre}</span></p>
        </div>
        <Link href="/dashboard/picking">
          <Button size="lg" className="gap-2 font-bold">
            <ClipboardList className="h-5 w-5" />
            Terminal de Picking
          </Button>
        </Link>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <ClipboardList className="h-4 w-4 text-muted-foreground" />
              Bandeja de Tareas de Depósito
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <PendientesList pendientes={pendientes} loading={loadingPendientes} />
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <Package className="h-4 w-4 text-muted-foreground" />
              Alertas de Stock
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {loadingInv ? (
              <div className="h-20 bg-muted/50 rounded-lg animate-pulse" />
            ) : inventario?.stockCriticos > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-500/10 text-amber-700 dark:text-amber-400 dark:border-amber-900/50">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                  <div>
                    <p className="text-xs font-semibold">{inventario.stockCriticos} productos con Stock Bajo</p>
                    <p className="text-[10.5px] text-muted-foreground mt-0.5">Requieren reposición inmediata.</p>
                  </div>
                </div>
                <div className="space-y-1">
                  {inventario.criticos.slice(0, 3).map((p: any) => (
                    <div key={p.id} className="flex justify-between items-center text-xs p-1 bg-muted/20 rounded">
                      <span className="truncate max-w-[150px]">{p.nombre}</span>
                      <span className="font-bold text-destructive">Stock: {p.stock}</span>
                    </div>
                  ))}
                </div>
                <Link href="/dashboard/productos" className="block text-center text-xs text-primary hover:underline font-semibold pt-1">
                  Ver catálogo completo
                </Link>
              </div>
            ) : (
              <div className="text-center py-6 text-xs text-muted-foreground">
                <CheckCircle2 className="h-8 w-8 mx-auto mb-2 text-green-500 opacity-60" />
                Nivel de stock óptimo
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
            <Rocket className="h-4 w-4 text-muted-foreground" />
            Accesos Rápidos Logística
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <Link href="/dashboard/picking" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Órdenes de Picking</p>
              <p className="text-xs text-muted-foreground mt-1">Preparación de pedidos confirmados.</p>
            </Link>
            <Link href="/dashboard/picking/tablet" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Modo Tablet</p>
              <p className="text-xs text-muted-foreground mt-1">Interfaz simplificada para operarios.</p>
            </Link>
            <Link href="/dashboard/productos/transferencias" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Transferencias Stock</p>
              <p className="text-xs text-muted-foreground mt-1">Movimientos entre depósitos / sucursales.</p>
            </Link>
            <Link href="/dashboard/productos" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Inventario de Productos</p>
              <p className="text-xs text-muted-foreground mt-1">Stock de insumos y mercadería.</p>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function DashboardVendedor({ user, authHeaders }: { user: any; authHeaders: () => HeadersInit }) {
  const { pendientes, loading: loadingPendientes } = usePendientes("vendedor_ruta")

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Panel de Ventas y Ruta</h1>
          <p className="text-muted-foreground text-sm mt-1">Ejecutivo Comercial: <span className="font-semibold text-foreground">{user?.nombre}</span></p>
        </div>
        <Link href="/dashboard/pos">
          <Button size="lg" className="gap-2 font-bold">
            <DollarSign className="h-5 w-5" />
            Nueva Cotización / Venta
          </Button>
        </Link>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <Users className="h-4 w-4 text-muted-foreground" />
              Alertas y Pendientes Comerciales
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <PendientesList pendientes={pendientes} loading={loadingPendientes} />
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              Mi Actividad
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="rounded-lg border p-3 bg-muted/10 text-center">
              <p className="text-xs text-muted-foreground">Objetivo de Venta Mensual</p>
              <p className="text-2xl font-bold mt-1">$1.500.000</p>
              <div className="h-2 bg-muted rounded-full mt-3 overflow-hidden">
                <div className="h-full bg-primary" style={{ width: "65%" }} />
              </div>
              <p className="text-[10px] text-muted-foreground mt-1.5">Llevás acumulado el 65% del mes.</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
            <Rocket className="h-4 w-4 text-muted-foreground" />
            Accesos Rápidos
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <Link href="/dashboard/ventas/presupuestos" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Presupuestos / Cotizaciones</p>
              <p className="text-xs text-muted-foreground mt-1">Crear y enviar cotizaciones a clientes.</p>
            </Link>
            <Link href="/dashboard/clientes" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Cartera de Clientes</p>
              <p className="text-xs text-muted-foreground mt-1">Ver saldos, CUITs y límites de crédito.</p>
            </Link>
            <Link href="/dashboard/listas-precio" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Listas de Precios</p>
              <p className="text-xs text-muted-foreground mt-1">Consultar descuentos por rubro y cliente.</p>
            </Link>
            <Link href="/vendedor" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Vendedor en Ruta</p>
              <p className="text-xs text-muted-foreground mt-1">Terminal de autoventa móvil para viajantes.</p>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function DashboardContador({ user, authHeaders }: { user: any; authHeaders: () => HeadersInit }) {
  const { pendientes, loading: loadingPendientes } = usePendientes("contador")
  const [periodo, setPeriodo] = useState<any>(null)
  const [loadingPer, setLoadingPer] = useState(true)

  useEffect(() => {
    fetch("/api/contabilidad/periodos", { headers: authHeaders() })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          setPeriodo(data.find((p: any) => p.estado === "abierto") ?? data[0])
        }
      })
      .catch(() => {})
      .finally(() => setLoadingPer(false))
  }, [authHeaders])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Panel Contable y Fiscal</h1>
          <p className="text-muted-foreground text-sm mt-1">Estudio Contable: <span className="font-semibold text-foreground">{user?.nombre}</span></p>
        </div>
        <Link href="/dashboard/impuestos">
          <Button size="lg" className="gap-2 font-bold">
            <FileText className="h-5 w-5" />
            Libros IVA Digitales
          </Button>
        </Link>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <Shield className="h-4 w-4 text-muted-foreground" />
              Alertas y Pendientes Fiscales
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <PendientesList pendientes={pendientes} loading={loadingPendientes} />
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <Clock className="h-4 w-4 text-muted-foreground" />
              Período Fiscal Activo
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {loadingPer ? (
              <div className="h-20 bg-muted/50 rounded-lg animate-pulse" />
            ) : periodo ? (
              <div className="space-y-4">
                <div className="p-3 rounded-lg border bg-muted/20">
                  <p className="text-xs text-muted-foreground">Mes/Año de Cierre</p>
                  <p className="text-2xl font-bold mt-1">{periodo.mes}/{periodo.anio}</p>
                  <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-green-500 inline-block animate-pulse" />
                    Estado: {periodo.estado}
                  </p>
                </div>
                <Link href="/dashboard/contabilidad/periodos" className="block">
                  <Button variant="outline" size="sm" className="w-full text-xs font-semibold">
                    Gestionar Períodos
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="text-center py-6 text-xs text-muted-foreground">
                No hay períodos fiscales cargados en el sistema.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
            <Rocket className="h-4 w-4 text-muted-foreground" />
            Accesos Rápidos
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <Link href="/dashboard/impuestos" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Libros IVA F.2002</p>
              <p className="text-xs text-muted-foreground mt-1">Exportar archivos para AFIP IVA Digital.</p>
            </Link>
            <Link href="/dashboard/contabilidad" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Asientos Contables</p>
              <p className="text-xs text-muted-foreground mt-1">Crear asientos contables manuales y automáticos.</p>
            </Link>
            <Link href="/dashboard/contabilidad/balance" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Balance Sumas y Saldos</p>
              <p className="text-xs text-muted-foreground mt-1">Consultar saldos mensuales de cuentas.</p>
            </Link>
            <Link href="/dashboard/configuracion" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Configuración Fiscal</p>
              <p className="text-xs text-muted-foreground mt-1">Certificados, CUIT y alícuotas AFIP.</p>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function DashboardMozo({ user, authHeaders }: { user: any; authHeaders: () => HeadersInit }) {
  const { pendientes, loading: loadingPendientes } = usePendientes("mozo")
  const [mesas, setMesas] = useState<any[]>([])
  const [loadingMesas, setLoadingMesas] = useState(true)

  useEffect(() => {
    fetch("/api/hospitalidad", { headers: authHeaders() })
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.mesas)) {
          setMesas(data.mesas)
        }
      })
      .catch(() => {})
      .finally(() => setLoadingMesas(false))
  }, [authHeaders])

  const mesasAbiertas = mesas.filter(m => m.estado === "abierta")

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Panel de Hospitalidad y Salón</h1>
          <p className="text-muted-foreground text-sm mt-1">Mozo: <span className="font-semibold text-foreground">{user?.nombre}</span></p>
        </div>
        <Link href="/dashboard/hospitalidad">
          <Button size="lg" className="gap-2 font-bold">
            <UtensilsCrossed className="h-5 w-5" />
            Mapa de Mesas
          </Button>
        </Link>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <Clock className="h-4 w-4 text-muted-foreground" />
              Pendientes y Alertas de Comandas
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <PendientesList pendientes={pendientes} loading={loadingPendientes} />
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <UtensilsCrossed className="h-4 w-4 text-muted-foreground" />
              Mesas de mi Turno
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {loadingMesas ? (
              <div className="h-20 bg-muted/50 rounded-lg animate-pulse" />
            ) : mesasAbiertas.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground font-semibold ">{mesasAbiertas.length} Mesas Abiertas</p>
                <div className="grid grid-cols-2 gap-2">
                  {mesasAbiertas.map((m: any) => (
                    <Link key={m.id} href="/dashboard/hospitalidad" className="p-2 border rounded-lg hover:border-primary text-center hover:bg-primary/5 transition-all">
                      <p className="font-bold text-sm">Mesa {m.numero}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">Capacidad: {m.capacidad}</p>
                    </Link>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-center py-6 text-xs text-muted-foreground">
                <CheckCircle2 className="h-8 w-8 mx-auto mb-2 text-green-500 opacity-60" />
                No tenés mesas activas.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
            <Rocket className="h-4 w-4 text-muted-foreground" />
            Accesos Rápidos
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <Link href="/dashboard/hospitalidad" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Salón Principal</p>
              <p className="text-xs text-muted-foreground mt-1">Ver mesas, comandas y cierres.</p>
            </Link>
            <Link href="/dashboard/toma-pedidos" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Toma de Pedidos</p>
              <p className="text-xs text-muted-foreground mt-1">Cargar comanda rápida para mesa.</p>
            </Link>
            <Link href="/dashboard/hospitalidad/kds" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Pantalla de Cocina (KDS)</p>
              <p className="text-xs text-muted-foreground mt-1">Ver platos listos para servir.</p>
            </Link>
            <Link href="/dashboard/agenda" className="group rounded-lg border bg-background/70 px-4 py-3 hover:border-primary hover:bg-primary/5 transition-all">
              <p className="font-semibold text-sm">Agenda Turnos</p>
              <p className="text-xs text-muted-foreground mt-1">Reservas de comensales.</p>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default function DashboardPage() {
  const router = useRouter()
  const user = useAuthStore((s) => s.user)
  const rol = user?.rol
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [periodo, setPeriodo] = useState("hoy")
  const [rubro, setRubro] = useState<Rubro>("otro")
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null)
  const [usingDemo, setUsingDemo] = useState(false)
  const [modoLite, setModoLite] = useState<string>("completo")
  const [demoIndustryId, setDemoIndustryId] = useState<string | null>(null)
  const [productosSku, setProductosSku] = useState<Record<string, boolean> | null>(null)
  const [reportesPaywallOpen, setReportesPaywallOpen] = useState(false)

  const authHeaders = useCallback((): HeadersInit => {
    const token = localStorage.getItem("token")
    return token ? { Authorization: `Bearer ${token}` } : {}
  }, [])

  useEffect(() => {
    if (demoIndustryId === "fumigacion" || productosSku?.["niche.fumigacion"] === true || modoLite === "fumigacion") {
      router.replace("/dashboard/fumigacion")
    }
  }, [demoIndustryId, productosSku, modoLite, router])

  // Dynamic role dashboard selection
  if (rol === "cajero") {
    return <DashboardCajero user={user} authHeaders={authHeaders} />
  }
  if (rol === "deposito") {
    return <DashboardDeposito user={user} authHeaders={authHeaders} />
  }
  if (rol === "vendedor" || rol === "vendedor_ruta") {
    return <DashboardVendedor user={user} authHeaders={authHeaders} />
  }
  if (rol === "contador") {
    return <DashboardContador user={user} authHeaders={authHeaders} />
  }
  if (rol === "mozo") {
    return <DashboardMozo user={user} authHeaders={authHeaders} />
  }

  const cargarStats = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/estadisticas/dashboard?periodo=${periodo}`, { headers: authHeaders() })
      const data = await res.json()
      if (res.status === 402 || data.codigo === "CAP_REPORTES_48H") {
        setLoading(false)
        setReportesPaywallOpen(true)
        return
      }
      const parsed: DashboardStats = {
        resumenMes: {
          totalVentas: data.ventas?.totalVentas ?? data.resumenMes?.totalVentas ?? 0,
          totalFacturas: data.ventas?.totalFacturas ?? data.resumenMes?.totalFacturas ?? 0,
          totalCompras: data.compras?.totalCompras ?? data.resumenMes?.totalCompras ?? 0,
          ivaDebito: data.iva?.debito ?? data.resumenMes?.ivaDebito ?? 0,
          ivaCredito: data.iva?.credito ?? data.resumenMes?.ivaCredito ?? 0,
          ivaPagar: data.iva?.saldo ?? data.resumenMes?.ivaPagar ?? 0,
          variacionVentas: data.resumenMes?.variacionVentas ?? 0,
        },
        ventasPorMes: data.ventasPorMes ?? data.ventasMensuales ?? [],
        topClientes: data.topClientes ?? [],
        alertas: data.alertas ?? { stockBajo: 0, cajaAbierta: false },
      }
      // If all values are zero, overlay demo data so the dashboard looks alive
      const isEmpty =
        parsed.resumenMes.totalVentas === 0 &&
        parsed.resumenMes.totalCompras === 0 &&
        parsed.ventasPorMes.length === 0 &&
        parsed.topClientes.length === 0
      if (isEmpty) {
        parsed.resumenMes = {
          totalVentas: 2_847_600, totalFacturas: 142, totalCompras: 1_350_200,
          ivaDebito: 597_996, ivaCredito: 283_542, ivaPagar: 314_454, variacionVentas: 12.4,
        }
        parsed.ventasPorMes = [
          { mes: "Ene", ventas: 1_820_000, facturas: 90 },
          { mes: "Feb", ventas: 2_110_000, facturas: 105 },
          { mes: "Mar", ventas: 1_960_000, facturas: 98 },
          { mes: "Abr", ventas: 2_480_000, facturas: 115 },
          { mes: "May", ventas: 2_310_000, facturas: 110 },
          { mes: "Jun", ventas: 2_847_600, facturas: 142 },
        ]
        parsed.topClientes = [
          { cliente: "Distribuidora Norte S.A.", total: 485_200, facturas: 24 },
          { cliente: "Comercial del Sur SRL",  total: 342_100, facturas: 18 },
          { cliente: "PyME Tech Argentina",     total: 278_900, facturas: 15 },
          { cliente: "Ferretería Central",      total: 195_400, facturas: 12 },
          { cliente: "Almacén Don Pedro",       total: 156_800, facturas: 9 },
        ]
        parsed.alertas = { stockBajo: 3, cajaAbierta: true }
        setUsingDemo(true)
      } else {
        setUsingDemo(false)
      }
      setStats(parsed)
      setLastUpdate(new Date())
    } catch {
      setStats({
        resumenMes: {
          totalVentas: 2_847_600, totalFacturas: 142, totalCompras: 1_350_200,
          ivaDebito: 597_996, ivaCredito: 283_542, ivaPagar: 314_454, variacionVentas: 12.4,
        },
        ventasPorMes: [
          { mes: "Ene", ventas: 1_820_000, facturas: 90 },
          { mes: "Feb", ventas: 2_110_000, facturas: 105 },
          { mes: "Mar", ventas: 1_960_000, facturas: 98 },
          { mes: "Abr", ventas: 2_480_000, facturas: 115 },
          { mes: "May", ventas: 2_310_000, facturas: 110 },
          { mes: "Jun", ventas: 2_847_600, facturas: 142 },
        ],
        topClientes: [
          { cliente: "Distribuidora Norte S.A.", total: 485_200, facturas: 24 },
          { cliente: "Comercial del Sur SRL",  total: 342_100, facturas: 18 },
          { cliente: "PyME Tech Argentina",     total: 278_900, facturas: 15 },
        ],
        alertas: { stockBajo: 3, cajaAbierta: true },
      })
      setUsingDemo(true)
    } finally {
      setLoading(false)
    }
  }

  const cargarRubro = useCallback(async () => {
    try {
      const res = await fetch("/api/config/empresa", { headers: authHeaders() })
      if (!res.ok) return
      const data = await res.json()
      setRubro(normalizeRubroValue(data?.rubro))
      if (data?.modoLite) setModoLite(data.modoLite)
      if (data?.demoIndustryId) setDemoIndustryId(data.demoIndustryId)
      
      const prodRes = await fetch("/api/platform/productos", { headers: authHeaders() })
      if (prodRes.ok) {
        const prodData = await prodRes.json()
        setProductosSku(prodData?.mapa || {})
      }
    } catch {
      setRubro("otro")
    }
  }, [authHeaders])

  useEffect(() => {
    const savedPeriodo = typeof window !== "undefined" ? window.localStorage.getItem("dashboard:periodo") : null
    if (savedPeriodo && ["hoy", "ayer", "mes", "trimestre", "anio"].includes(savedPeriodo)) {
      setPeriodo(savedPeriodo)
    }
  }, [])

  useEffect(() => {
    cargarStats()
    const interval = setInterval(cargarStats, 5 * 60 * 1000)
    return () => clearInterval(interval)
  }, [periodo])

  useEffect(() => {
    if (typeof window !== "undefined") window.localStorage.setItem("dashboard:periodo", periodo)
  }, [periodo])

  useEffect(() => {
    cargarRubro()
  }, [cargarRubro])

  const formatCurrency = (v: number) =>
    new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(v)

  if (loading && !stats) {
    return (
      <div className="space-y-6">
        <SkeletonCard className="h-28" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <SkeletonKPI key={i} />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <SkeletonCard className="lg:col-span-2 h-72" />
          <SkeletonCard className="h-72" />
        </div>
      </div>
    )
  }

  if (modoLite !== "completo") {
    const shell = getActiveProductShell(modoLite, productosSku)
    if (shell) {
      return (
        <ProductDashboardHome
          shell={shell}
          authHeaders={authHeaders}
          empresaId={user?.empresaId}
        />
      )
    }
  }

  const s = stats!
  const rubroConfig = getRubroUx(rubro)
  const saludOperativa = Math.max(
    0,
    100
      - (s.alertas.stockBajo > 0 ? 20 : 0)
      - (!s.alertas.cajaAbierta ? 25 : 0)
      - (s.resumenMes.ivaPagar > 0 ? 15 : 0)
      - (s.resumenMes.totalVentas === 0 ? 15 : 0),
  )
  const saludLabel =
    saludOperativa >= 85 ? "Excelente" : saludOperativa >= 65 ? "Aceptable" : "Requiere atención"
  const saludColorClass =
    saludOperativa >= 85 ? "text-green-700" : saludOperativa >= 65 ? "text-amber-700" : "text-red-700"

  const ivaData = [
    { name: "IVA Débito", value: s.resumenMes.ivaDebito, color: "var(--chart-3)" },
    { name: "IVA Crédito", value: s.resumenMes.ivaCredito, color: "var(--chart-2)" },
  ]
  const hoyTexto = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date())
  const primaryAction = rubroConfig.quickActions?.[0]

  return (
    <div className="space-y-6">
      <RubroSetupChecklist rubro={rubro} />

      {/* Cabecera única ejecutiva */}
      <MotionFadeDown>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Buen día, {user?.nombre?.split(" ")[0] || "equipo"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              <span className="capitalize">{hoyTexto}</span>
              {" · "}
              <span className="font-medium text-foreground">{rubroConfig.nombre}</span>
              {lastUpdate && (
                <span className="ml-2 text-xs text-muted-foreground/80">
                  · Actualizado {lastUpdate.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={periodo} onValueChange={setPeriodo}>
              <SelectTrigger className="h-9 w-36 bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hoy">Hoy</SelectItem>
                <SelectItem value="ayer">Hoy y ayer</SelectItem>
                <SelectItem value="mes">Este mes</SelectItem>
                <SelectItem value="trimestre">Trimestre</SelectItem>
                <SelectItem value="anio">Este año</SelectItem>
              </SelectContent>
            </Select>

            <Button variant="outline" size="icon" onClick={cargarStats} disabled={loading} className="h-9 w-9 bg-card">
              <RefreshCw className={`h-4 w-4 text-muted-foreground ${loading ? "animate-spin" : ""}`} />
            </Button>

            {primaryAction && (
              <Button size="sm" className="h-9 bg-primary font-semibold text-primary-foreground hover:bg-primary/90" asChild>
                <Link href={primaryAction.href}>{primaryAction.label}</Link>
              </Button>
            )}
          </div>
        </div>
      </MotionFadeDown>

      {/* Banner único en modo demostración */}
      {usingDemo && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-[var(--shadow-soft)]">
          <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
            <Sparkles className="h-4 w-4 shrink-0 text-primary" />
            <span>
              <strong className="text-foreground">Modo demostración</strong> — Cargá tus productos o hacé tu primera venta en POS para ver cifras reales.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
              <Link href="/dashboard/stock">Cargar productos</Link>
            </Button>
            <Button size="sm" className="h-8 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90" asChild>
              <Link href="/dashboard/pos">Ir a Caja / POS</Link>
            </Button>
          </div>
        </div>
      )}

      {/* Alertas operativas accionables */}
      {(s.alertas.stockBajo > 0 || !s.alertas.cajaAbierta) && (
        <div className="flex flex-wrap gap-2.5">
          {s.alertas.stockBajo > 0 && (
            <Link
              href="/dashboard/productos"
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-muted)] px-3 py-1.5 text-xs font-medium text-[var(--status-warning-foreground)] transition-opacity hover:opacity-90"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{s.alertas.stockBajo} producto(s) con stock bajo</span>
            </Link>
          )}
          {!s.alertas.cajaAbierta && (
            <Link
              href="/dashboard/caja"
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-muted)] px-3 py-1.5 text-xs font-medium text-[var(--status-info-foreground)] transition-opacity hover:opacity-90"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>La caja no está abierta</span>
            </Link>
          )}
        </div>
      )}

      {/* 4 KPI cards separadas con footer comparativo */}
      <MotionList className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          titulo="Ventas del período"
          valor={formatCurrency(s.resumenMes.totalVentas)}
          rawValue={s.resumenMes.totalVentas}
          subtitulo={`${s.resumenMes.totalFacturas} ventas cerradas`}
          icon={DollarSign}
          variacion={s.resumenMes.variacionVentas}
          href="/dashboard/ventas"
        />
        <KPICard
          titulo="Compras del período"
          valor={formatCurrency(s.resumenMes.totalCompras)}
          rawValue={s.resumenMes.totalCompras}
          subtitulo="Comprobantes de compra"
          icon={ShoppingCart}
          href="/dashboard/compras"
        />
        <KPICard
          titulo="Impuestos (IVA)"
          valor={formatCurrency(s.resumenMes.ivaPagar)}
          rawValue={s.resumenMes.ivaPagar}
          subtitulo={`Débito $${s.resumenMes.ivaDebito.toLocaleString("es-AR")} | Crédito $${s.resumenMes.ivaCredito.toLocaleString("es-AR")}`}
          icon={FileText}
          href="/dashboard/impuestos"
        />
        <KPICard
          titulo="Margen bruto estimado"
          valor={formatCurrency(s.resumenMes.totalVentas - s.resumenMes.totalCompras)}
          rawValue={s.resumenMes.totalVentas - s.resumenMes.totalCompras}
          subtitulo="Ventas − Compras"
          icon={s.resumenMes.totalVentas >= s.resumenMes.totalCompras ? TrendingUp : TrendingDown}
          colorClass={
            s.resumenMes.totalVentas >= s.resumenMes.totalCompras
              ? ""
              : "text-[var(--status-error-foreground)]"
          }
        />
      </MotionList>

      {/* Gráfico principal siempre visible + panel lateral de Salud & IVA */}
      <ScrollReveal>
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold">Evolución de Ingresos</CardTitle>
              <p className="text-xs text-muted-foreground">Facturado mensual en ARS</p>
            </CardHeader>
            <CardContent className="pt-2">
              {s.ventasPorMes.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-56 text-muted-foreground text-sm gap-2">
                  <BarChart3 className="h-10 w-10 opacity-20" />
                  <p>Emití tu primera factura para ver el gráfico</p>
                  <Button variant="outline" size="sm" className="text-xs mt-1" asChild>
                    <Link href="/dashboard/ventas">Ir a Facturación</Link>
                  </Button>
                </div>
              ) : (
                <ChartContainer
                  config={{ ventas: { label: "Ventas", color: "var(--chart-1)" } }}
                  className="h-[240px] w-full aspect-auto"
                >
                  <BarChart data={s.ventasPorMes} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="claverRevGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="mes"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                      tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                      formatter={(v: number) => [formatCurrency(v), "Ventas"]}
                      contentStyle={{
                        backgroundColor: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: "10px",
                        boxShadow: "var(--shadow-soft)",
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="ventas" radius={[8, 8, 0, 0]} animationDuration={700} animationEasing="ease-out">
                      {s.ventasPorMes.map((_, i) => (
                        <Cell
                          key={i}
                          fill={i === s.ventasPorMes.length - 1 ? "var(--chart-1)" : "url(#claverRevGrad)"}
                          stroke={i === s.ventasPorMes.length - 1 ? "none" : "var(--chart-1)"}
                          strokeOpacity={i === s.ventasPorMes.length - 1 ? 0 : 0.35}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold">Salud operativa & IVA</CardTitle>
              <p className="text-xs text-muted-foreground">Posición fiscal y estado general</p>
            </CardHeader>
            <CardContent className="pt-2 space-y-4">
              <div className="flex items-center gap-3.5 rounded-lg border border-border/70 bg-muted/25 p-3">
                <div className="relative h-14 w-14 shrink-0">
                  <svg className="h-14 w-14 -rotate-90" viewBox="0 0 64 64">
                    <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" className="text-muted" strokeWidth="5" />
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      className={saludOperativa >= 85 ? "text-emerald-500" : saludOperativa >= 65 ? "text-amber-500" : "text-red-500"}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={`${(saludOperativa / 100) * 163.36} 163.36`}
                    />
                  </svg>
                  <span className={`absolute inset-0 flex items-center justify-center text-xs font-bold tabular-nums ${saludColorClass}`}>
                    {saludOperativa}%
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className={`text-xs font-semibold ${saludColorClass}`}>{saludLabel}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    Caja, stock, actividad de ventas e IVA
                  </p>
                </div>
              </div>

              {s.resumenMes.ivaDebito + s.resumenMes.ivaCredito === 0 ? (
                <div className="flex flex-col items-center justify-center h-28 text-muted-foreground text-xs gap-1.5">
                  <FileText className="h-6 w-6 opacity-25" />
                  <p className="text-center">El IVA se calcula desde tus facturas</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={140}>
                  <PieChart>
                    <Pie
                      data={ivaData}
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={56}
                      dataKey="value"
                      paddingAngle={3}
                      animationDuration={750}
                    >
                      {ivaData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(v: number) => formatCurrency(v)}
                      contentStyle={{
                        backgroundColor: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: "10px",
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              )}

              <div className="rounded-lg border border-border/70 bg-muted/35 p-3 text-center">
                <p className="text-[11px] text-muted-foreground">Posición neta de IVA</p>
                <p className={`mt-0.5 text-lg font-bold tabular-nums ${s.resumenMes.ivaPagar > 0 ? "text-[var(--status-error-foreground)]" : "text-[var(--status-success-foreground)]"}`}>
                  {s.resumenMes.ivaPagar > 0 ? "A pagar " : "A favor "}
                  {formatCurrency(Math.abs(s.resumenMes.ivaPagar))}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </ScrollReveal>

      {/* Fila inferior operativa: Cartera + Accesos a la izquierda, Alertas IA a la derecha */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {s.topClientes.length > 0 && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-base font-semibold">Principales clientes</CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">Facturación acumulada del período</p>
                </div>
                <Button variant="outline" size="sm" className="h-8 text-xs" asChild>
                  <Link href="/dashboard/clientes">Ver todos</Link>
                </Button>
              </CardHeader>
              <CardContent className="pt-2">
                <div className="space-y-3.5">
                  {s.topClientes.map((c, i) => {
                    const pct = s.resumenMes.totalVentas > 0 ? (c.total / s.resumenMes.totalVentas) * 100 : 0
                    return (
                      <div key={i} className="flex items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold text-muted-foreground tabular-nums">
                          {i + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <p className="font-medium text-sm truncate">{c.cliente}</p>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge variant="secondary" className="text-[11px] font-medium tabular-nums">
                                {c.facturas} fact.
                              </Badge>
                              <p className="font-semibold text-sm tabular-nums">{formatCurrency(c.total)}</p>
                            </div>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(pct, 100)}%` }} />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                <Rocket className="h-4 w-4 text-muted-foreground" />
                Accesos rápidos de {rubroConfig.nombre}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-1">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {rubroConfig.quickActions.map((action) => (
                  <Link
                    key={action.label}
                    href={action.href}
                    className="group rounded-lg border border-border bg-background/60 px-3.5 py-2.5 text-sm font-medium hover:border-primary/40 hover:bg-primary/5 transition-all flex items-center justify-between"
                  >
                    <span className="truncate">{action.label}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        <div>
          <AIInsightsWidget />
        </div>
      </div>

      <PaywallModal
        open={reportesPaywallOpen}
        onOpenChange={setReportesPaywallOpen}
        disparoKey="reportes_historicos"
      />
    </div>
  )
}


// ─── AI Insights Widget ───────────────────────────────────────────────────────

interface AlertaIA {
  id: number
  tipo: string
  prioridad: string
  titulo: string
  descripcion: string
  accion: string | null
}

function AIInsightsWidget() {
  const [alertas, setAlertas] = useState<AlertaIA[]>([])
  const [loaded, setLoaded] = useState(false)
  const [iaEnabled, setIaEnabled] = useState(true)

  useEffect(() => {
    // Check if IA module is active first
    fetch("/api/config/modulos")
      .then(r => r.json())
      .then(d => {
        if (d.ia === false) {
          setIaEnabled(false)
          setLoaded(true)
          return
        }
        return fetch("/api/ai/alertas?no_leidas=true")
          .then(r => r.json())
          .then(d => { if (d.success) setAlertas((d.data ?? []).slice(0, 3)) })
      })
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [])

  // Don't render the widget at all if IA is disabled
  if (!iaEnabled) return null

  const priColor: Record<string, string> = {
    alta: "text-red-500",
    media: "text-yellow-500",
    baja: "text-green-500",
  }

  return (
    <MotionCard>
      <Card>
        <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Bot className="h-4 w-4 text-primary" />
            Alertas IA
          </CardTitle>
          <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" asChild>
            <Link href="/dashboard/ia">
              <Sparkles className="h-3 w-3" />
              Abrir IA
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="pt-0">
          {!loaded ? (
            <p className="text-xs text-muted-foreground py-3">Cargando alertas...</p>
          ) : alertas.length === 0 ? (
            <div className="py-3 text-center text-sm text-muted-foreground">
              Sin alertas pendientes. <Link href="/dashboard/ia" className="text-primary hover:underline">Abrir asistente</Link>
            </div>
          ) : (
            <div className="space-y-2">
              {alertas.map(a => (
                <div key={a.id} className="flex items-start gap-2 py-1.5 border-b last:border-0">
                  <AlertTriangle className={`h-4 w-4 mt-0.5 shrink-0 ${priColor[a.prioridad] ?? "text-gray-400"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{a.titulo}</p>
                    <p className="text-xs text-muted-foreground line-clamp-1">{a.descripcion}</p>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0">{a.prioridad}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </MotionCard>
  )
}
