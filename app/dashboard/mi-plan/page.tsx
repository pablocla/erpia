"use client"

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import {
  ArrowRight,
  Check,
  CreditCard,
  Download,
  LifeBuoy,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { authFetch } from "@/lib/stores"
import { useToast } from "@/hooks/use-toast"
import { useComercialAccess } from "@/hooks/use-comercial-access"
import { formatTrialCountdown } from "@/lib/comercial/trial-service"
import { fmtPrecioArs } from "@/lib/comercial/sub-saas-catalog"
import { MpCheckoutReturn } from "@/components/billing/mp-checkout-return"
import { IaSaasCatalogPanel } from "@/components/comercial/ia-saas-catalog-panel"

type CondicionIvaForm = "" | "RI" | "MONOTRIBUTO" | "EXENTO" | "CF"

interface DatosFiscalesForm {
  cuit: string
  razonSocial: string
  condicionIva: CondicionIvaForm
}

interface ComprobanteSuscripcion {
  id: number
  periodo: string
  tipo: "A" | "B"
  estado: "pendiente" | "emitida"
  numero: string | null
  total: number
  cae: string | null
}

const CONDICIONES_IVA: { value: Exclude<CondicionIvaForm, "">; label: string }[] = [
  { value: "RI", label: "Responsable Inscripto (Factura A)" },
  { value: "MONOTRIBUTO", label: "Monotributista (Factura B)" },
  { value: "EXENTO", label: "Exento (Factura B)" },
  { value: "CF", label: "Consumidor Final (Factura B)" },
]

export default function MiPlanPage() {
  const { toast } = useToast()
  const { trial, access, loading } = useComercialAccess()
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [skuLoading, setSkuLoading] = useState<string | null>(null)
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly")
  const [fiscal, setFiscal] = useState<DatosFiscalesForm>({ cuit: "", razonSocial: "", condicionIva: "" })
  const [fiscalConfirmado, setFiscalConfirmado] = useState(false)
  const [fiscalGuardando, setFiscalGuardando] = useState(false)
  const [comprobantes, setComprobantes] = useState<ComprobanteSuscripcion[]>([])
  const [descargando, setDescargando] = useState<number | null>(null)

  const cargarFiscalYComprobantes = useCallback(async () => {
    try {
      const [rf, rc] = await Promise.all([
        authFetch("/api/billing/datos-fiscales"),
        authFetch("/api/billing/comprobantes"),
      ])
      if (rf.ok) {
        const d = await rf.json()
        const src = d.datos ?? d.sugerencia
        if (src) {
          setFiscal({
            cuit: src.cuit ?? "",
            razonSocial: src.razonSocial ?? "",
            condicionIva: (src.condicionIva ?? "") as CondicionIvaForm,
          })
        }
        setFiscalConfirmado(Boolean(d.confirmados))
      }
      if (rc.ok) {
        const d = await rc.json()
        setComprobantes(Array.isArray(d.comprobantes) ? d.comprobantes : [])
      }
    } catch {
      /* la página sigue usable sin estos datos */
    }
  }, [])

  useEffect(() => {
    void cargarFiscalYComprobantes()
  }, [cargarFiscalYComprobantes])

  const fiscalCompleto =
    fiscal.razonSocial.trim().length >= 2 &&
    fiscal.condicionIva !== "" &&
    (fiscal.condicionIva === "CF" || fiscal.cuit.replace(/\D/g, "").length === 11)

  function avisarFiscalFaltante(mensaje?: string) {
    toast({
      title: "Faltan tus datos de facturación",
      description: mensaje ?? "Completá CUIT, razón social y condición frente al IVA antes de pagar.",
      variant: "destructive",
    })
    document.getElementById("datos-facturacion")?.scrollIntoView({ behavior: "smooth" })
  }

  async function guardarFiscal() {
    setFiscalGuardando(true)
    try {
      const res = await authFetch("/api/billing/datos-fiscales", {
        method: "PUT",
        body: JSON.stringify(fiscal),
      })
      const data = await res.json()
      if (res.ok) {
        setFiscalConfirmado(true)
        toast({ title: "Datos de facturación guardados" })
      } else {
        toast({ title: "Revisá tus datos", description: data.error, variant: "destructive" })
      }
    } catch {
      toast({ title: "Error de conexión", variant: "destructive" })
    } finally {
      setFiscalGuardando(false)
    }
  }

  async function descargarComprobante(c: ComprobanteSuscripcion) {
    setDescargando(c.id)
    try {
      const res = await authFetch(`/api/billing/comprobantes/${c.id}/pdf`)
      if (!res.ok) throw new Error("pdf")
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `claver-${c.tipo}-${c.periodo}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast({ title: "No se pudo descargar el comprobante", variant: "destructive" })
    } finally {
      setDescargando(null)
    }
  }

  async function handleUpgrade() {
    if (!fiscalCompleto) {
      avisarFiscalFaltante()
      return
    }
    setCheckoutLoading(true)
    try {
      const res = await authFetch("/api/billing/create-subscription", {
        method: "POST",
        body: JSON.stringify({ billingCycle, datosFiscales: fiscal }),
      })
      const data = await res.json()
      if (res.status === 400 && data.code === "DATOS_FISCALES_REQUERIDOS") {
        avisarFiscalFaltante(data.error)
        return
      }
      if (res.ok && data.paidWithCredit) {
        toast({
          title: "Pagado con crédito partner",
          description: data.message ?? "Suscripción activada sin Mercado Pago.",
        })
        window.location.reload()
        return
      }
      if (res.ok && data.init_point) {
        window.location.href = data.init_point
        return
      }
      toast({
        title: "No se pudo iniciar el pago",
        description: data.error ?? "Intentá de nuevo.",
        variant: "destructive",
      })
    } catch {
      toast({ title: "Error de conexión", variant: "destructive" })
    } finally {
      setCheckoutLoading(false)
    }
  }

  async function handleSubscribeSku(sku: string) {
    setSkuLoading(sku)
    try {
      const res = await authFetch("/api/billing/subscribe", {
        method: "POST",
        body: JSON.stringify(fiscalCompleto ? { sku, datosFiscales: fiscal } : { sku }),
      })
      const data = await res.json()
      if (res.status === 400 && data.code === "DATOS_FISCALES_REQUERIDOS") {
        avisarFiscalFaltante(data.error)
        return
      }
      if (res.ok && data.free) {
        toast({ title: data.message ?? "Módulo activado" })
        window.location.reload()
        return
      }
      if (res.ok && data.paidWithCredit) {
        toast({
          title: "Activado con crédito partner",
          description: data.message,
        })
        window.location.reload()
        return
      }
      if (res.ok && data.init_point) {
        window.location.href = data.init_point
        return
      }
      toast({
        title: "No se pudo activar",
        description: data.error ?? "Intentá de nuevo.",
        variant: "destructive",
      })
    } catch {
      toast({ title: "Error de conexión", variant: "destructive" })
    } finally {
      setSkuLoading(null)
    }
  }

  const monetizados = access?.monetizados ?? []
  const gratis = monetizados.filter((m) => m.gratisPermanente)
  const enTrial = monetizados.filter((m) => m.enTrial && !m.gratisPermanente)
  const expirados = monetizados.filter((m) => m.expirado && !m.gratisPermanente)
  const pagados = monetizados.filter((m) => !m.gratisPermanente && !m.enTrial && !m.expirado)
  const upsells = access?.upsellSkus ?? []
  const precioUpgrade = access?.precioUpgradeArs ?? 0

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <MpCheckoutReturn />

      <div>
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Mi plan</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Gestioná tu suscripción, trial y módulos de pago desde acá.
        </p>
      </div>

      {loading ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Cargando estado de tu plan…
          </CardContent>
        </Card>
      ) : (
        <>
          {access?.mpAutorizado ? (
            <Card className="border-[var(--status-success-border)] bg-[var(--status-success-muted)]">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Check className="h-5 w-5 text-[var(--status-success)]" />
                  Suscripción activa
                </CardTitle>
                <CardDescription>
                  Tu pago con Mercado Pago está autorizado. Todos los módulos contratados están habilitados.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : trial?.activo ? (
            <Card className="border-primary/30 bg-primary/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-muted-foreground" />
                  {access?.tieneAnclaGratis ? "Libreta gratis + módulos en trial" : "Período de prueba activo"}
                </CardTitle>
                <CardDescription>
                  {access?.ofertaLema ??
                    `Te quedan ${formatTrialCountdown(trial.diasRestantes)} para probar los módulos de pago.`}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{formatTrialCountdown(trial.diasRestantes)}</Badge>
                <span className="text-xs text-muted-foreground">
                  Vence el{" "}
                  {new Intl.DateTimeFormat("es-AR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                  }).format(new Date(trial.expiresAt))}
                </span>
              </CardContent>
            </Card>
          ) : trial?.expirado ? (
            <Card className="border-destructive/30 bg-destructive/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg">Trial finalizado</CardTitle>
                <CardDescription>
                  {access?.tieneAnclaGratis
                    ? "Tu libreta sigue gratis. Activá caja y stock para seguir vendiendo."
                    : "Activá un plan para continuar sin límites."}
                </CardDescription>
              </CardHeader>
            </Card>
          ) : null}

          {(gratis.length > 0 || enTrial.length > 0 || pagados.length > 0 || expirados.length > 0) && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Tus módulos</CardTitle>
                {access?.ofertaNombre && (
                  <CardDescription>{access.ofertaNombre}</CardDescription>
                )}
              </CardHeader>
              <CardContent className="space-y-2">
                {[...gratis, ...pagados, ...enTrial, ...expirados].map((m) => (
                  <div
                    key={m.sku}
                    className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{m.nombre}</p>
                      <p className="text-xs text-muted-foreground">{m.sku}</p>
                    </div>
                    <Badge
                      variant={
                        m.gratisPermanente
                          ? "secondary"
                          : m.expirado
                            ? "destructive"
                            : m.enTrial
                              ? "outline"
                              : "default"
                      }
                    >
                      {m.gratisPermanente
                        ? "Gratis"
                        : m.expirado
                          ? "Vencido"
                          : m.enTrial
                            ? "Trial"
                            : "Activo"}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {!access?.mpAutorizado && precioUpgrade > 0 && (
            <Card>
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Activar plan completo</CardTitle>
                    <CardDescription>
                      Incluye caja, stock y facturación según tu oferta actual.
                    </CardDescription>
                  </div>
                  <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setBillingCycle("monthly")}
                      className={`rounded-md px-2.5 py-1 font-medium transition ${
                        billingCycle === "monthly" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      Mensual
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle("annual")}
                      className={`rounded-md px-2.5 py-1 font-medium transition ${
                        billingCycle === "annual" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      Anual · 2 meses gratis
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-2xl font-bold tabular-nums">
                      {fmtPrecioArs(billingCycle === "annual" ? precioUpgrade * 10 : precioUpgrade)}
                      <span className="text-sm font-normal text-muted-foreground">
                        {billingCycle === "annual" ? "/año + IVA" : "/mes + IVA"}
                      </span>
                    </p>
                    {billingCycle === "annual" && (
                      <Badge variant="secondary" className="text-[11px]">
                        Ahorrás {fmtPrecioArs(precioUpgrade * 2)}
                      </Badge>
                    )}
                  </div>
                </div>
                <Button className="sm:ml-auto" disabled={checkoutLoading} onClick={() => void handleUpgrade()}>
                  <CreditCard className="h-4 w-4 mr-2" />
                  {checkoutLoading ? "Redirigiendo…" : "Pagar con Mercado Pago"}
                </Button>
              </CardContent>
            </Card>
          )}

          <Card id="datos-facturacion">
            <CardHeader>
              <CardTitle className="text-base">Datos de facturación</CardTitle>
              <CardDescription>
                {fiscalConfirmado
                  ? "Con estos datos te emitimos la factura de cada pago."
                  : "Los necesitamos antes de pagar para emitirte la factura A o B."}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="fiscal-cuit">CUIT</Label>
                <Input
                  id="fiscal-cuit"
                  inputMode="numeric"
                  placeholder="30-12345678-9"
                  value={fiscal.cuit}
                  onChange={(e) => setFiscal((f) => ({ ...f, cuit: e.target.value }))}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="fiscal-condicion">Condición frente al IVA</Label>
                <select
                  id="fiscal-condicion"
                  className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                  value={fiscal.condicionIva}
                  onChange={(e) =>
                    setFiscal((f) => ({ ...f, condicionIva: e.target.value as CondicionIvaForm }))
                  }
                >
                  <option value="">Elegí una opción</option>
                  {CONDICIONES_IVA.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="fiscal-razon">Razón social</Label>
                <Input
                  id="fiscal-razon"
                  value={fiscal.razonSocial}
                  onChange={(e) => setFiscal((f) => ({ ...f, razonSocial: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!fiscalCompleto || fiscalGuardando}
                  onClick={() => void guardarFiscal()}
                >
                  {fiscalGuardando ? "Guardando…" : "Guardar datos"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <section className="space-y-2">
            <h2 className="text-base font-semibold tracking-tight">Mis comprobantes de suscripción</h2>
            {comprobantes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Todavía no hay comprobantes. Se generan cuando Mercado Pago confirma el pago.
              </p>
            ) : (
              <div className="rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Período</TableHead>
                      <TableHead>Comprobante</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">PDF</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {comprobantes.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="tabular-nums">{c.periodo}</TableCell>
                        <TableCell>
                          Factura {c.tipo}
                          {c.numero ? <span className="text-muted-foreground"> · {c.numero}</span> : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPrecioArs(c.total)}</TableCell>
                        <TableCell>
                          <Badge variant={c.estado === "emitida" ? "secondary" : "outline"}>
                            {c.estado === "emitida" ? "Emitida" : "Pendiente de emisión"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={descargando === c.id}
                            onClick={() => void descargarComprobante(c)}
                          >
                            <Download className="h-3.5 w-3.5 mr-1.5" />
                            {descargando === c.id ? "…" : "Descargar"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>

          <Card>
            <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4">
              <div>
                <p className="text-sm font-medium">¿Preferís que te lo dejemos listo?</p>
                <p className="text-xs text-muted-foreground">
                  Puesta en marcha 1 a 1 + alta certificado ARCA: {fmtPrecioArs(35000)} pago único.
                </p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/dashboard/especialista">
                  Ver puesta en marcha
                  <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          {upsells.length > 0 && !access?.mpAutorizado && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Sumar módulos</CardTitle>
                <CardDescription>Activá solo lo que necesitás, cuando lo necesitás.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {upsells.map((u) => (
                  <Button
                    key={u.sku}
                    variant="outline"
                    size="sm"
                    disabled={skuLoading != null}
                    onClick={() => void handleSubscribeSku(u.sku)}
                  >
                    {skuLoading === u.sku ? "…" : `${u.nombre} · ${fmtPrecioArs(u.precioArs)}`}
                  </Button>
                ))}
              </CardContent>
            </Card>
          )}

          <IaSaasCatalogPanel showTiers />

          <div className="flex flex-wrap gap-3 text-sm">
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/apps">
                Ver marketplace
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Link>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/claver/contacto">
                <LifeBuoy className="h-3.5 w-3.5 mr-1.5" />
                Hablar con ventas
              </Link>
            </Button>
          </div>
        </>
      )}
    </div>
  )
}