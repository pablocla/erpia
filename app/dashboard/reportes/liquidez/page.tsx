"use client"

import { useState } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  MessageCircle,
  TrendingUp,
  Wallet,
} from "lucide-react"
import { PageShell, PageHeader, KpiStrip, StatusBadge } from "@/components/layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { EmptyState } from "@/components/ui/empty-state"
import { useAuthFetch } from "@/hooks/use-auth-fetch"
import type {
  AgingBloque,
  CashFlowHorizonte,
  EstadoFlujoEfectivo,
} from "@/lib/reportes/liquidez-service"

interface AgingResponse {
  fechaCorte: string
  posicionNeta: number
  cobrar: AgingBloque
  pagar: AgingBloque
}

interface CashFlowResponse {
  fechaBase: string
  saldoActualCaja: number
  cajasAbiertas: number
  horizontes: CashFlowHorizonte[]
  tieneAlertaDeficit: boolean
}

const fmtArs = (v: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(v)

const fmtFecha = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-AR")
}

function bucketVariant(key: string) {
  if (key === "al_dia") return "success" as const
  if (key === "d1_30") return "warning" as const
  return "error" as const
}

export default function LiquidezReportesPage() {
  const hoy = new Date()
  const [desde, setDesde] = useState(
    new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString().slice(0, 10),
  )
  const [hasta, setHasta] = useState(hoy.toISOString().slice(0, 10))

  const { data: aging, isLoading: loadingAging } = useAuthFetch<AgingResponse>("/api/reportes/aging")
  const { data: cashFlow, isLoading: loadingCf } = useAuthFetch<CashFlowResponse>(
    "/api/reportes/cash-flow",
  )
  const { data: efe, isLoading: loadingEfe } = useAuthFetch<EstadoFlujoEfectivo>(
    `/api/contabilidad/flujo-efectivo?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`,
  )

  function exportarEfeCsv() {
    if (!efe) return
    const rows = [
      ["Sección", "Concepto", "Monto ARS"],
      ["Inicio", "Saldo inicial de efectivo", String(efe.saldoInicial)],
      ["Operativas", "Cobros de clientes / ventas", String(efe.operativas.cobrosClientes)],
      ["Operativas", "Otros ingresos operativos", String(efe.operativas.otrosIngresosOperativos)],
      ["Operativas", "Pagos a proveedores / compras", String(-efe.operativas.pagosProveedores)],
      ["Operativas", "Otros egresos operativos", String(-efe.operativas.otrosEgresosOperativos)],
      ["Operativas", "Flujo neto operativo", String(efe.operativas.neto)],
      ["Inversión", "Ingresos de inversión", String(efe.inversion.ingresos)],
      ["Inversión", "Egresos de inversión", String(-efe.inversion.egresos)],
      ["Inversión", "Flujo neto inversión", String(efe.inversion.neto)],
      ["Financiación", "Ingresos de financiación", String(efe.financiacion.ingresos)],
      ["Financiación", "Egresos de financiación", String(-efe.financiacion.egresos)],
      ["Financiación", "Flujo neto financiación", String(efe.financiacion.neto)],
      ["Cierre", "Variación neta del período", String(efe.variacionNeta)],
      ["Cierre", "Saldo final de efectivo", String(efe.saldoFinal)],
    ]
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `estado-flujo-efectivo-${efe.desde}-a-${efe.hasta}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const loading = loadingAging || loadingCf

  return (
    <PageShell>
      <PageHeader
        variant="surface"
        title="Liquidez, Aging y Flujo de Efectivo"
        description="Antigüedad de saldos por cobrar y pagar, proyección de caja a 30/60/90 días y Estado de Flujo de Efectivo (EFE)."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/cuentas-cobrar">Cuentas por Cobrar</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/caja">Caja</Link>
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <Spinner className="h-8 w-8" />
        </div>
      ) : (
        <>
          <KpiStrip
            items={[
              {
                label: "Saldo actual en caja",
                value: fmtArs(cashFlow?.saldoActualCaja ?? 0),
                hint: `${cashFlow?.cajasAbiertas ?? 0} caja(s) abierta(s)`,
                icon: Wallet,
              },
              {
                label: "Por cobrar vencido",
                value: fmtArs(aging?.cobrar.totalVencido ?? 0),
                hint: `Total CxC: ${fmtArs(aging?.cobrar.total ?? 0)}`,
                icon: ArrowDownLeft,
                tone: (aging?.cobrar.totalVencido ?? 0) > 0 ? "warning" : "success",
              },
              {
                label: "Por pagar vencido",
                value: fmtArs(aging?.pagar.totalVencido ?? 0),
                hint: `Total CxP: ${fmtArs(aging?.pagar.total ?? 0)}`,
                icon: ArrowUpRight,
                tone: (aging?.pagar.totalVencido ?? 0) > 0 ? "error" : "neutral",
              },
              {
                label: "Proyección a 30 días",
                value: fmtArs(cashFlow?.horizontes[0]?.saldoProyectado ?? 0),
                hint: cashFlow?.tieneAlertaDeficit
                  ? "Atención: déficit proyectado"
                  : "Posición proyectada positiva",
                icon: TrendingUp,
                tone: cashFlow?.tieneAlertaDeficit ? "error" : "success",
              },
            ]}
          />

          <Tabs defaultValue="aging" className="space-y-4">
            <TabsList className="flex flex-wrap">
              <TabsTrigger value="aging">Aging CxC / CxP</TabsTrigger>
              <TabsTrigger value="cashflow">Cash Flow 30 / 60 / 90 días</TabsTrigger>
              <TabsTrigger value="efe">Estado de Flujo de Efectivo (EFE)</TabsTrigger>
            </TabsList>

            {/* ─── TAB 1: AGING ─── */}
            <TabsContent value="aging" className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                {[
                  { title: "Antigüedad Cuentas por Cobrar (Clientes)", data: aging?.cobrar },
                  { title: "Antigüedad Cuentas por Pagar (Proveedores)", data: aging?.pagar },
                ].map((bloque) => (
                  <Card key={bloque.title}>
                    <CardHeader>
                      <CardTitle className="text-base">{bloque.title}</CardTitle>
                      <CardDescription>
                        Total pendiente: {fmtArs(bloque.data?.total ?? 0)} · Vencido:{" "}
                        {fmtArs(bloque.data?.totalVencido ?? 0)}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {(bloque.data?.buckets ?? []).map((b) => (
                        <div key={b.key} className="space-y-1">
                          <div className="flex items-center justify-between text-sm">
                            <span className="flex items-center gap-2">
                              <StatusBadge variant={bucketVariant(b.key)}>{b.label}</StatusBadge>
                              <span className="text-xs text-muted-foreground">({b.cantidad})</span>
                            </span>
                            <span className="font-semibold tabular-nums">
                              {fmtArs(b.monto)}{" "}
                              <span className="text-xs font-normal text-muted-foreground">
                                ({b.porcentaje}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${Math.min(100, b.porcentaje)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                ))}
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Detalle de saldos por cobrar (acción rápida)</CardTitle>
                  <CardDescription>
                    Ordenado por mayor atraso. Enviá recordatorio por WhatsApp en 1 clic.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {!aging?.cobrar.detalle.length ? (
                    <EmptyState
                      icon={Wallet}
                      title="Sin saldos pendientes de cobro"
                      description="Cuando tengas ventas en cuenta corriente o cuotas pendientes aparecerán acá."
                    />
                  ) : (
                    <div className="divide-y divide-border">
                      {aging.cobrar.detalle.slice(0, 30).map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-foreground">
                                {item.contraparteNombre}
                              </span>
                              <StatusBadge variant={bucketVariant(item.bucket)}>
                                {item.diasAtraso > 0 ? `${item.diasAtraso}d atraso` : "Al día"}
                              </StatusBadge>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {item.referencia} · Vence {fmtFecha(item.fechaVencimiento)}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-semibold tabular-nums">
                              {fmtArs(item.saldo)}
                            </span>
                            {item.whatsappUrl && (
                              <Button variant="outline" size="sm" asChild>
                                <a href={item.whatsappUrl} target="_blank" rel="noopener noreferrer">
                                  <MessageCircle className="mr-1.5 h-4 w-4" />
                                  Cobrar WA
                                </a>
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ─── TAB 2: CASH FLOW 30/60/90 ─── */}
            <TabsContent value="cashflow" className="space-y-4">
              {cashFlow?.tieneAlertaDeficit && (
                <Card className="border-destructive/40">
                  <CardContent className="flex items-center gap-3 p-4 text-sm">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" />
                    <span>
                      <strong>Alerta de liquidez:</strong> algún horizonte proyecta saldo negativo. Revisá
                      los vencimientos de CxP/cheques o acelerá cobranzas vencidas.
                    </span>
                  </CardContent>
                </Card>
              )}

              <div className="grid gap-4 md:grid-cols-3">
                {(cashFlow?.horizontes ?? []).map((h) => (
                  <Card key={h.dias}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{h.label}</CardTitle>
                        <StatusBadge variant={h.alertaDeficit ? "error" : "success"}>
                          {h.alertaDeficit ? "Déficit" : "Superávit"}
                        </StatusBadge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Ingresos esperados</span>
                        <span className="font-medium tabular-nums">{fmtArs(h.ingresosEsperados)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Egresos esperados</span>
                        <span className="font-medium tabular-nums">{fmtArs(h.egresosEsperados)}</span>
                      </div>
                      <div className="flex justify-between border-t border-border pt-2">
                        <span className="text-muted-foreground">Flujo neto</span>
                        <span className="font-semibold tabular-nums">{fmtArs(h.flujoNeto)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-medium">Saldo proyectado</span>
                        <span className="text-base font-bold tabular-nums">
                          {fmtArs(h.saldoProyectado)}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </TabsContent>

            {/* ─── TAB 3: ESTADO DE FLUJO DE EFECTIVO (EFE) ─── */}
            <TabsContent value="efe" className="space-y-4">
              <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-base">Estado de Flujo de Efectivo (Método Directo)</CardTitle>
                    <CardDescription>
                      Movimientos de caja agrupados en actividades operativas, de inversión y financiación.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type="date"
                      value={desde}
                      onChange={(e) => setDesde(e.target.value)}
                      className="w-36"
                    />
                    <Input
                      type="date"
                      value={hasta}
                      onChange={(e) => setHasta(e.target.value)}
                      className="w-36"
                    />
                    <Button variant="outline" size="sm" onClick={exportarEfeCsv} disabled={!efe}>
                      <Download className="mr-1.5 h-4 w-4" />
                      CSV
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {loadingEfe || !efe ? (
                    <div className="flex justify-center py-8">
                      <Spinner className="h-6 w-6" />
                    </div>
                  ) : (
                    <div className="space-y-4 text-sm">
                      <div className="flex justify-between rounded-lg bg-muted/50 px-4 py-2.5 font-medium">
                        <span>Saldo inicial de efectivo ({fmtFecha(efe.desde)})</span>
                        <span className="tabular-nums">{fmtArs(efe.saldoInicial)}</span>
                      </div>

                      <div className="space-y-1.5 rounded-lg border border-border p-4">
                        <p className="font-semibold">1. Actividades Operativas</p>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Cobros de clientes / ventas</span>
                          <span className="tabular-nums">{fmtArs(efe.operativas.cobrosClientes)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Otros ingresos operativos</span>
                          <span className="tabular-nums">
                            {fmtArs(efe.operativas.otrosIngresosOperativos)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Pagos a proveedores / compras</span>
                          <span className="tabular-nums">
                            {fmtArs(-efe.operativas.pagosProveedores)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Otros egresos operativos</span>
                          <span className="tabular-nums">
                            {fmtArs(-efe.operativas.otrosEgresosOperativos)}
                          </span>
                        </div>
                        <div className="flex justify-between border-t border-border pt-2 font-semibold">
                          <span>Flujo neto operativo</span>
                          <span className="tabular-nums">{fmtArs(efe.operativas.neto)}</span>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5 rounded-lg border border-border p-4">
                          <p className="font-semibold">2. Actividades de Inversión</p>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Ingresos</span>
                            <span className="tabular-nums">{fmtArs(efe.inversion.ingresos)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Egresos</span>
                            <span className="tabular-nums">{fmtArs(-efe.inversion.egresos)}</span>
                          </div>
                          <div className="flex justify-between border-t border-border pt-2 font-semibold">
                            <span>Neto inversión</span>
                            <span className="tabular-nums">{fmtArs(efe.inversion.neto)}</span>
                          </div>
                        </div>

                        <div className="space-y-1.5 rounded-lg border border-border p-4">
                          <p className="font-semibold">3. Actividades de Financiación</p>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Ingresos</span>
                            <span className="tabular-nums">{fmtArs(efe.financiacion.ingresos)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Egresos</span>
                            <span className="tabular-nums">{fmtArs(-efe.financiacion.egresos)}</span>
                          </div>
                          <div className="flex justify-between border-t border-border pt-2 font-semibold">
                            <span>Neto financiación</span>
                            <span className="tabular-nums">{fmtArs(efe.financiacion.neto)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1 rounded-lg bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <span className="font-semibold">
                          Saldo final de efectivo ({fmtFecha(efe.hasta)}) · Variación{" "}
                          {fmtArs(efe.variacionNeta)}
                        </span>
                        <span className="text-lg font-bold tabular-nums">{fmtArs(efe.saldoFinal)}</span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </PageShell>
  )
}
