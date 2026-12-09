"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  Loader2,
  Plus,
  Building2,
  FileSpreadsheet,
  Download,
  BookOpen,
  Copy,
  CheckCircle2,
  Coins,
} from "lucide-react"
import { useAuthFetch } from "@/hooks/use-auth-fetch"
import { authFetch, getToken } from "@/lib/stores"
import { PageShell, PageHeader } from "@/components/layout"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"

interface ClienteRow {
  linkId: number
  permisos: string
  empresa: {
    id: number
    nombre: string
    cuit: string
    email: string | null
    rubro: string
  }
  trial: { diasRestantes: number; expirado: boolean } | null
  indicadores?: {
    facturasMes: number
    caePendientes: number
    ventasMesArs: number
    semaforo: "verde" | "amarillo" | "rojo"
  }
}

interface InvitacionPendiente {
  id: number
  estudioEmpresaId: number
  estudioEmpresa: {
    id: number
    nombre: string
    cuit: string
    email: string | null
  }
}

interface ComisionesEstudio {
  tienePerfilPartner: boolean
  disponibleArs: number
  pendienteArs: number
  liquidadoArs: number
  referidosTotal: number
  referidosPagos: number
  contadorGratisElegible: boolean
  referralUrl: string | null
}

function periodoDefault() {
  const d = new Date()
  return { mes: d.getMonth() + 1, anio: d.getFullYear() }
}

const fmtArs = (n: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n)

function semaforoBadgeClass(semaforo: "verde" | "amarillo" | "rojo") {
  if (semaforo === "rojo") return "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400"
  if (semaforo === "amarillo") return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
  return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
}

function ContadorMultiEmpresaContent() {
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const autorizarParam = searchParams.get("autorizar")

  const { data, isLoading, mutate } = useAuthFetch<{
    clientes: ClienteRow[]
    estudioEmpresaId: number
    invitacionLink?: string
    invitacionesPendientes?: InvitacionPendiente[]
    comisiones?: ComisionesEstudio
  }>("/api/contador/clientes")
  const [clienteId, setClienteId] = useState("")
  const [estudioRef, setEstudioRef] = useState("")
  const [busy, setBusy] = useState(false)
  const [resumen, setResumen] = useState<Record<string, unknown> | null>(null)
  const def = periodoDefault()
  const [mes, setMes] = useState(String(def.mes))
  const [anio, setAnio] = useState(String(def.anio))
  const [exportandoId, setExportandoId] = useState<number | null>(null)

  useEffect(() => {
    if (autorizarParam?.trim()) {
      setEstudioRef(autorizarParam.trim())
    }
  }, [autorizarParam])

  async function vincular() {
    setBusy(true)
    try {
      const res = await authFetch("/api/contador/clientes", {
        method: "POST",
        body: JSON.stringify({
          action: "invitar",
          clienteEmpresaId: Number(clienteId),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Error")
      toast({
        title: json.pendienteAutorizacion ? "Solicitud enviada" : "Cliente ya vinculado",
        description: json.pendienteAutorizacion
          ? "El cliente debe aprobar el acceso desde su Portal Contador o con tu link de autorización."
          : undefined,
      })
      setClienteId("")
      mutate()
    } catch (e) {
      toast({
        title: "No se pudo invitar",
        description: e instanceof Error ? e.message : "Error",
        variant: "destructive",
      })
    } finally {
      setBusy(false)
    }
  }

  async function autorizarEstudio(overrideRef?: string) {
    const target = (overrideRef ?? estudioRef).trim()
    if (!target) return
    setBusy(true)
    try {
      const res = await authFetch("/api/contador/clientes", {
        method: "POST",
        body: JSON.stringify({
          action: "autorizar_estudio",
          estudioCuitOrId: target,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Error")
      toast({
        title: "Estudio autorizado",
        description: "Tu contador ya puede ver lecturas fiscales y exportar Libro IVA.",
      })
      setEstudioRef("")
      mutate()
    } catch (e) {
      toast({
        title: "Error",
        description: e instanceof Error ? e.message : "Error",
        variant: "destructive",
      })
    } finally {
      setBusy(false)
    }
  }

  async function rechazarInvitacion(estudioEmpresaId: number) {
    setBusy(true)
    try {
      const res = await authFetch("/api/contador/clientes", {
        method: "POST",
        body: JSON.stringify({
          action: "rechazar_invitacion",
          estudioEmpresaId,
        }),
      })
      if (!res.ok) throw new Error("No se pudo rechazar")
      toast({ title: "Invitación rechazada" })
      mutate()
    } catch (e) {
      toast({
        title: "Error",
        description: e instanceof Error ? e.message : "Error",
        variant: "destructive",
      })
    } finally {
      setBusy(false)
    }
  }

  function copiarLinkAutorizacion() {
    if (!data?.estudioEmpresaId) return
    const url = `${window.location.origin}/dashboard/contador?autorizar=${data.estudioEmpresaId}`
    void navigator.clipboard?.writeText(url)
    toast({
      title: "Link copiado",
      description: "Envíaselo a tu cliente para que autorice el acceso en 1 clic.",
    })
  }

  async function verResumen(empresaId: number) {
    setBusy(true)
    try {
      const res = await authFetch(`/api/contador/clientes/${empresaId}/resumen`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Error")
      setResumen(json)
    } catch (e) {
      toast({
        title: "Sin acceso",
        description: e instanceof Error ? e.message : "Error",
        variant: "destructive",
      })
    } finally {
      setBusy(false)
    }
  }

  async function exportarIva(empresaId: number, formato: "pack" | "citi" | "csv") {
    setExportandoId(empresaId)
    try {
      const token = getToken()
      const qs = new URLSearchParams({ mes, anio, formato })
      const res = await fetch(
        `/api/contador/clientes/${empresaId}/export-iva?${qs.toString()}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      )
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        throw new Error(json.error || `Error ${res.status}`)
      }
      const blob = await res.blob()
      const cd = res.headers.get("Content-Disposition")
      const match = cd?.match(/filename="?([^"]+)"?/)
      const filename =
        match?.[1] ?? `libro_iva_${empresaId}_${anio}-${mes.padStart(2, "0")}.zip`
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
      toast({
        title: "Exportación lista",
        description:
          formato === "citi"
            ? "CITI Ventas/Compras (SIAP) descargado"
            : formato === "csv"
              ? "Libro IVA CSV descargado"
              : "Pack contador completo descargado",
      })
    } catch (e) {
      toast({
        title: "No se pudo exportar",
        description: e instanceof Error ? e.message : "Error",
        variant: "destructive",
      })
    } finally {
      setExportandoId(null)
    }
  }

  const comisiones = data?.comisiones
  const pendientes = data?.invitacionesPendientes ?? []

  return (
    <PageShell>
      <PageHeader
        title="Portal del Contador"
        description="Autorización explícita de clientes, semáforo fiscal del mes, exportación Libro IVA Digital (SIAP) y comisiones de partner."
      />

      {autorizarParam && (
        <Card className="mb-4 border-emerald-500/40 bg-emerald-500/5">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <p className="font-semibold">Autorizar acceso de solo lectura al estudio #{autorizarParam}</p>
              <p className="text-xs text-muted-foreground">
                Podrá consultar resúmenes fiscales y descargar Libro IVA sin modificar tus datos.
              </p>
            </div>
            <Button disabled={busy} onClick={() => void autorizarEstudio(autorizarParam)}>
              <CheckCircle2 className="mr-2 h-4 w-4" />
              Autorizar ahora
            </Button>
          </CardContent>
        </Card>
      )}

      {pendientes.length > 0 && (
        <Card className="mb-4 border-amber-500/40 bg-amber-500/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Solicitudes pendientes de aprobación ({pendientes.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendientes.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col gap-2 rounded-lg border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-xs">
                  <p className="font-semibold text-sm">{inv.estudioEmpresa.nombre}</p>
                  <p className="text-muted-foreground">CUIT {inv.estudioEmpresa.cuit} · #{inv.estudioEmpresa.id}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void autorizarEstudio(String(inv.estudioEmpresaId))}>
                    Aceptar acceso
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void rechazarInvitacion(inv.estudioEmpresaId)}
                  >
                    Rechazar
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {comisiones && (
        <Card className="mb-4">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Coins className="h-5 w-5 text-primary shrink-0" />
              <div className="text-xs">
                <p className="text-sm font-semibold">Programa Partner / Estudio Contable</p>
                <p className="text-muted-foreground">
                  Referidos pagos: <strong className="font-mono">{comisiones.referidosPagos}</strong> / {comisiones.referidosTotal} ·
                  Disponible: <strong className="font-mono">{fmtArs(comisiones.disponibleArs)}</strong>
                  {comisiones.contadorGratisElegible && " · Pack Contador bonificado"}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {data?.estudioEmpresaId && (
                <Button size="sm" variant="outline" onClick={copiarLinkAutorizacion}>
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copiar link autorización
                </Button>
              )}
              <Button size="sm" variant="ghost" asChild>
                <Link href="/dashboard/partners">Ver comisiones</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="mb-4 border-primary/20 bg-primary/5">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="h-4 w-4" />
            Período de exportación IVA
          </CardTitle>
          <CardDescription>
            Elegí mes/año para descargas CITI, CSV o pack contador completo (compatible SIAP).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Mes</Label>
            <Select value={mes} onValueChange={setMes}>
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {String(m).padStart(2, "0")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Año</Label>
            <Input
              className="w-28"
              value={anio}
              onChange={(e) => setAnio(e.target.value)}
              inputMode="numeric"
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Como estudio: invitar cliente</CardTitle>
            <CardDescription>
              Envía solicitud por ID de empresa (queda pendiente hasta que el cliente apruebe)
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Input
              placeholder="empresaId del cliente"
              value={clienteId}
              onChange={(e) => setClienteId(e.target.value)}
            />
            <Button disabled={busy || !clienteId} onClick={() => void vincular()}>
              <Plus className="mr-2 h-4 w-4" />
              Invitar
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Como comercio: autorizar estudio</CardTitle>
            <CardDescription>CUIT o ID de la empresa del contador</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Input
              placeholder="CUIT o ID del estudio"
              value={estudioRef}
              onChange={(e) => setEstudioRef(e.target.value)}
            />
            <Button
              disabled={busy || !estudioRef}
              variant="outline"
              onClick={() => void autorizarEstudio()}
            >
              Autorizar
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">
            Clientes del estudio ({data?.clientes?.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {isLoading && (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {!isLoading && (data?.clientes?.length ?? 0) === 0 && (
            <p className="text-sm text-muted-foreground">
              Todavía no hay empresas autorizadas. Copiá tu link de autorización o pedile al cliente que
              acepte con tu CUIT/ID.
            </p>
          )}
          {data?.clientes?.map((c) => (
            <div
              key={c.linkId}
              className="flex flex-col gap-3 rounded-lg border p-3 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="flex items-start gap-2">
                <Building2 className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{c.empresa.nombre}</p>
                    {c.indicadores && (
                      <Badge variant="outline" className={`text-[10px] ${semaforoBadgeClass(c.indicadores.semaforo)}`}>
                        {c.indicadores.semaforo === "rojo"
                          ? `Atención (${c.indicadores.caePendientes} CAE pend.)`
                          : c.indicadores.semaforo === "amarillo"
                            ? "Sin mov. en el mes"
                            : "Al día"}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    CUIT {c.empresa.cuit} · #{c.empresa.id} · {c.empresa.rubro}
                    {c.indicadores &&
                      ` · ${c.indicadores.facturasMes} comp. · ${fmtArs(c.indicadores.ventasMesArs)}`}
                  </p>
                  <Badge variant="secondary" className="mt-1 text-[10px]">
                    {c.permisos}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void verResumen(c.empresa.id)}>
                  <FileSpreadsheet className="mr-1 h-3.5 w-3.5" />
                  Resumen mes
                </Button>
                <Button
                  size="sm"
                  disabled={exportandoId === c.empresa.id}
                  onClick={() => void exportarIva(c.empresa.id, "pack")}
                >
                  {exportandoId === c.empresa.id ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="mr-1 h-3.5 w-3.5" />
                  )}
                  Pack IVA
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={exportandoId === c.empresa.id}
                  onClick={() => void exportarIva(c.empresa.id, "citi")}
                >
                  CITI SIAP
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={exportandoId === c.empresa.id}
                  onClick={() => void exportarIva(c.empresa.id, "csv")}
                >
                  CSV
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <Link href="/dashboard/impuestos">Impuestos</Link>
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {resumen && (
        <Card className="mt-4 border-[var(--status-success-border)] bg-[var(--status-success-muted)]">
          <CardHeader>
            <CardTitle className="text-base">
              Resumen empresa #{String((resumen as { clienteEmpresaId?: number }).clienteEmpresaId)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="overflow-x-auto rounded-lg bg-background p-3 text-xs text-[var(--status-success)]">
              {JSON.stringify((resumen as { resumen?: unknown }).resumen ?? resumen, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}
    </PageShell>
  )
}

export default function ContadorMultiEmpresaPage() {
  return (
    <Suspense
      fallback={
        <PageShell>
          <p className="p-6 text-sm text-muted-foreground">Cargando portal del contador...</p>
        </PageShell>
      }
    >
      <ContadorMultiEmpresaContent />
    </Suspense>
  )
}
