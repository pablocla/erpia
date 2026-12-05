"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import {
  Leaf,
  Users,
  ShieldCheck,
  AlertTriangle,
  MessageCircle,
  Scale,
  ShoppingCart,
  Receipt,
  FlaskConical,
  Sprout,
  Plus,
  Search,
  CheckCircle2,
  ExternalLink,
  Package,
} from "lucide-react"
import { PageShell, PageHeader, KpiStrip, StatusBadge, PageToolbar } from "@/components/layout"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { EmptyState } from "@/components/ui/empty-state"
import { Spinner } from "@/components/ui/spinner"
import { useAuthFetch } from "@/hooks/use-auth-fetch"
import { authFetch } from "@/lib/stores"
import { useToast } from "@/hooks/use-toast"

interface SocioClub {
  clienteId: number
  nombre: string
  dni: string | null
  cuit: string | null
  telefono: string | null
  email: string | null
  membresia: {
    id: number
    estado: string
    fechaFin: string
    planNombre: string
    planPrecio: number
  } | null
  legal: {
    nroSocio: string | null
    reprocannCodigo: string | null
    reprocannVencimiento: string | null
    cupoMensualGr: number | null
    medicoTratante: string | null
    vinculacionOng: "vinculado" | "pendiente" | "rechazado" | null
    dniVerificado: boolean
    consentimientoFirmado: boolean
    actaIngresoFirmada: boolean
    observacionesLegales: string | null
  }
  reprocannEstado: "vigente" | "por_vencer" | "vencido" | "sin_reprocann"
  diasRestantes: number | null
  completitudLegalPct: number
  faltantesLegales: string[]
  consumidoMesGr: number
  cupoMensualGr: number
  cupoDisponibleGr: number
  whatsapp: {
    cuota: string | null
    reprocann: string | null
    dispensa: string | null
    general: string | null
  }
}

interface ResumenClub {
  periodo: string
  kpis: {
    totalSocios: number
    sociosReprocannVigente: number
    sociosReprocannAlerta: number
    plantasActivas: number
    cupoPlantasOng: number | null
    ciclosActivos: number
    insumosBajoStock: number
    totalComprasMes: number
    totalVentasMes: number
    totalAportesDispensasMes: number
    totalGramosDispensadosMes: number
  }
  perfilOng: {
    nombreOng: string | null
    reprocannNumero: string | null
    reprocannVencimiento: string | null
    cupoPlantas: number | null
    cupoSuperficieM2: number | null
    responsableTecnico: string | null
  } | null
  socios: SocioClub[]
  dispensasMes: Array<{
    id: number
    fecha: string
    clienteId: number | null
    socioNombre: string
    gramos: number
    cepa: string
    lote: string | null
    aporteArs: number
    medioPago: string | null
    notas: string | null
  }>
  ciclosActivos: Array<{
    id: number
    numero: string
    etapa: string
    plantasActuales: number
    sala: string
    genetica: string
    tipo: string
  }>
  insumos: Array<{
    id: number
    codigo: string
    nombre: string
    categoria: string
    unidad: string
    stockActual: number
    stockMinimo: number
    costoUnitario: number
    bajoStock: boolean
  }>
  comprasMes: Array<{
    id: number
    numero: string
    fecha: string
    proveedor: string
    total: number
    observaciones: string | null
  }>
  facturasMes: Array<{
    id: number
    tipo: string
    numero: number
    fecha: string
    cliente: string
    total: number
    estado: string
  }>
}

const fmtArs = (v: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(v)

const fmtFecha = (iso: string | null | undefined) => {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("es-AR")
}

function reprocannBadge(estado: SocioClub["reprocannEstado"]) {
  switch (estado) {
    case "vigente":
      return { variant: "success" as const, label: "REPROCANN vigente" }
    case "por_vencer":
      return { variant: "warning" as const, label: "Por vencer" }
    case "vencido":
      return { variant: "error" as const, label: "REPROCANN vencido" }
    default:
      return { variant: "neutral" as const, label: "Sin REPROCANN" }
  }
}

export default function ClubCanabicoPage() {
  const { toast } = useToast()
  const { data, isLoading, error, mutate } = useAuthFetch<ResumenClub>("/api/club-canabico/resumen")

  const [busqueda, setBusqueda] = useState("")
  const [filtroLegal, setFiltroLegal] = useState<"todos" | "alerta" | "vigente" | "sin_reprocann">("todos")

  // Modal Legajo Legal
  const [socioEditando, setSocioEditando] = useState<SocioClub | null>(null)
  const [savingLegal, setSavingLegal] = useState(false)
  const [legalForm, setLegalForm] = useState({
    nroSocio: "",
    reprocannCodigo: "",
    reprocannVencimiento: "",
    cupoMensualGr: "40",
    medicoTratante: "",
    vinculacionOng: "vinculado" as "vinculado" | "pendiente" | "rechazado",
    dniVerificado: false,
    consentimientoFirmado: false,
    actaIngresoFirmada: false,
    observacionesLegales: "",
  })

  // Modal Dispensa
  const [socioDispensa, setSocioDispensa] = useState<SocioClub | null>(null)
  const [savingDispensa, setSavingDispensa] = useState(false)
  const [dispensaForm, setDispensaForm] = useState({
    gramos: "10",
    cepa: "",
    lote: "",
    aporteArs: "0",
    medioPago: "efectivo",
    notas: "",
  })

  // Modal Nuevo Socio rápido
  const [nuevoSocioOpen, setNuevoSocioOpen] = useState(false)
  const [savingSocio, setSavingSocio] = useState(false)
  const [nuevoSocioForm, setNuevoSocioForm] = useState({
    nombre: "",
    dni: "",
    telefono: "",
    email: "",
  })

  const sociosFiltrados = useMemo(() => {
    const list = data?.socios ?? []
    const q = busqueda.trim().toLowerCase()
    return list.filter((s) => {
      if (filtroLegal === "alerta" && s.reprocannEstado !== "por_vencer" && s.reprocannEstado !== "vencido") {
        return false
      }
      if (filtroLegal === "vigente" && s.reprocannEstado !== "vigente") return false
      if (filtroLegal === "sin_reprocann" && s.reprocannEstado !== "sin_reprocann") return false
      if (!q) return true
      return (
        s.nombre.toLowerCase().includes(q) ||
        (s.dni ?? "").toLowerCase().includes(q) ||
        (s.telefono ?? "").toLowerCase().includes(q) ||
        (s.legal.reprocannCodigo ?? "").toLowerCase().includes(q) ||
        (s.legal.nroSocio ?? "").toLowerCase().includes(q)
      )
    })
  }, [data?.socios, busqueda, filtroLegal])

  function abrirLegajo(s: SocioClub) {
    setSocioEditando(s)
    setLegalForm({
      nroSocio: s.legal.nroSocio ?? "",
      reprocannCodigo: s.legal.reprocannCodigo ?? "",
      reprocannVencimiento: s.legal.reprocannVencimiento ?? "",
      cupoMensualGr: String(s.cupoMensualGr || 40),
      medicoTratante: s.legal.medicoTratante ?? "",
      vinculacionOng: s.legal.vinculacionOng ?? "pendiente",
      dniVerificado: s.legal.dniVerificado,
      consentimientoFirmado: s.legal.consentimientoFirmado,
      actaIngresoFirmada: s.legal.actaIngresoFirmada,
      observacionesLegales: s.legal.observacionesLegales ?? "",
    })
  }

  async function guardarLegajo(e: React.FormEvent) {
    e.preventDefault()
    if (!socioEditando) return
    setSavingLegal(true)
    try {
      const res = await authFetch("/api/club-canabico/socios", {
        method: "PUT",
        body: JSON.stringify({
          clienteId: socioEditando.clienteId,
          nroSocio: legalForm.nroSocio || null,
          reprocannCodigo: legalForm.reprocannCodigo || null,
          reprocannVencimiento: legalForm.reprocannVencimiento || null,
          cupoMensualGr: Number(legalForm.cupoMensualGr) || 40,
          medicoTratante: legalForm.medicoTratante || null,
          vinculacionOng: legalForm.vinculacionOng,
          dniVerificado: legalForm.dniVerificado,
          consentimientoFirmado: legalForm.consentimientoFirmado,
          actaIngresoFirmada: legalForm.actaIngresoFirmada,
          observacionesLegales: legalForm.observacionesLegales || null,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || "No se pudo guardar el legajo")
      toast({ title: "Legajo actualizado", description: `Documentación legal de ${socioEditando.nombre} guardada.` })
      setSocioEditando(null)
      await mutate()
    } catch (err) {
      toast({
        title: "Error al guardar legajo",
        description: err instanceof Error ? err.message : "Intentá nuevamente",
        variant: "destructive",
      })
    } finally {
      setSavingLegal(false)
    }
  }

  function abrirDispensa(s: SocioClub) {
    setSocioDispensa(s)
    setDispensaForm({
      gramos: String(Math.min(10, s.cupoDisponibleGr || 10)),
      cepa: data?.ciclosActivos[0]?.genetica ?? "",
      lote: data?.ciclosActivos[0]?.numero ?? "",
      aporteArs: "0",
      medioPago: "efectivo",
      notas: "",
    })
  }

  async function guardarDispensa(e: React.FormEvent) {
    e.preventDefault()
    if (!socioDispensa) return
    setSavingDispensa(true)
    try {
      const res = await authFetch("/api/club-canabico/dispensas", {
        method: "POST",
        body: JSON.stringify({
          clienteId: socioDispensa.clienteId,
          gramos: Number(dispensaForm.gramos),
          cepa: dispensaForm.cepa,
          lote: dispensaForm.lote || null,
          aporteArs: Number(dispensaForm.aporteArs) || 0,
          medioPago: dispensaForm.medioPago,
          notas: dispensaForm.notas || null,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || "No se pudo registrar la dispensa")
      toast({
        title: "Dispensa registrada",
        description: `${dispensaForm.gramos}g (${dispensaForm.cepa}) para ${socioDispensa.nombre}.`,
      })
      setSocioDispensa(null)
      await mutate()
    } catch (err) {
      toast({
        title: "No se pudo registrar",
        description: err instanceof Error ? err.message : "Revisá cupo y REPROCANN",
        variant: "destructive",
      })
    } finally {
      setSavingDispensa(false)
    }
  }

  async function crearSocioRapido(e: React.FormEvent) {
    e.preventDefault()
    if (!nuevoSocioForm.nombre.trim()) return
    setSavingSocio(true)
    try {
      const res = await authFetch("/api/clientes", {
        method: "POST",
        body: JSON.stringify({
          nombre: nuevoSocioForm.nombre.trim(),
          dni: nuevoSocioForm.dni.trim() || undefined,
          telefono: nuevoSocioForm.telefono.trim() || undefined,
          email: nuevoSocioForm.email.trim() || undefined,
          tipoPersona: "persona_fisica",
          condicionIva: "Consumidor Final",
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || "No se pudo crear el socio")
      toast({ title: "Socio creado", description: "Ya podés completar su legajo REPROCANN." })
      setNuevoSocioOpen(false)
      setNuevoSocioForm({ nombre: "", dni: "", telefono: "", email: "" })
      await mutate()
    } catch (err) {
      toast({
        title: "Error al crear socio",
        description: err instanceof Error ? err.message : "Intentá nuevamente",
        variant: "destructive",
      })
    } finally {
      setSavingSocio(false)
    }
  }

  function abrirWhatsApp(url: string | null, socioNombre: string) {
    if (!url) {
      toast({
        title: "Sin teléfono cargado",
        description: `Cargá el celular de ${socioNombre} en Clientes para mandar WhatsApp en 1 clic.`,
        variant: "destructive",
      })
      return
    }
    window.open(url, "_blank", "noopener,noreferrer")
  }

  if (isLoading) {
    return (
      <PageShell>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Spinner className="h-8 w-8" />
        </div>
      </PageShell>
    )
  }

  if (error || !data) {
    return (
      <PageShell>
        <EmptyState
          icon={AlertTriangle}
          title="No se pudo cargar el panel del Club Cannábico"
          description="Revisá tu conexión o sesión e intentá nuevamente."
          action={<Button onClick={() => void mutate()}>Reintentar</Button>}
        />
      </PageShell>
    )
  }

  return (
    <PageShell>
      <PageHeader
        variant="surface"
        title={data.perfilOng?.nombreOng || "Club Cannábico · Gestión Integral"}
        description="Socios, legajo legal REPROCANN, cupos, dispensas, cultivo, insumos, compras y aportes en un solo lugar."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/agro/cannabis">
                <Sprout className="mr-1.5 h-4 w-4" />
                Cultivo ONG
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/compras">
                <ShoppingCart className="mr-1.5 h-4 w-4" />
                Compras
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/ventas">
                <Receipt className="mr-1.5 h-4 w-4" />
                Ventas / Aportes
              </Link>
            </Button>
            <Button size="sm" onClick={() => setNuevoSocioOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Nuevo socio
            </Button>
          </div>
        }
      />

      <KpiStrip
        items={[
          {
            label: "Socios registrados",
            value: String(data.kpis.totalSocios),
            hint: `${data.kpis.sociosReprocannVigente} REPROCANN vigentes`,
            icon: Users,
          },
          {
            label: "Alertas legales",
            value: String(data.kpis.sociosReprocannAlerta),
            hint: "Por vencer (<30d) o vencidos",
            icon: ShieldCheck,
            tone: data.kpis.sociosReprocannAlerta > 0 ? "warning" : "success",
          },
          {
            label: "Plantas / Insumos",
            value:
              data.kpis.cupoPlantasOng != null
                ? `${data.kpis.plantasActivas}/${data.kpis.cupoPlantasOng}`
                : String(data.kpis.plantasActivas),
            hint: `${data.kpis.insumosBajoStock} insumos bajo stock`,
            icon: Leaf,
          },
          {
            label: "Aportes + Ventas (mes)",
            value: fmtArs(data.kpis.totalVentasMes + data.kpis.totalAportesDispensasMes),
            hint: `${data.kpis.totalGramosDispensadosMes}g dispensados · Compras ${fmtArs(data.kpis.totalComprasMes)}`,
            icon: Receipt,
          },
        ]}
      />

      <Tabs defaultValue="socios" className="space-y-4">
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="socios">Socios y Legajo Legal ({data.socios.length})</TabsTrigger>
          <TabsTrigger value="dispensas">Ventas, Aportes y Dispensas ({data.dispensasMes.length})</TabsTrigger>
          <TabsTrigger value="insumos">Compras e Insumos ({data.insumos.length})</TabsTrigger>
          <TabsTrigger value="cultivo">Cultivo y Marco Legal ONG ({data.ciclosActivos.length})</TabsTrigger>
        </TabsList>

        {/* ─── TAB 1: SOCIOS + LEGAJO LEGAL + BOTONES RÁPIDOS WHATSAPP ─── */}
        <TabsContent value="socios" className="space-y-4">
          <PageToolbar
            left={
              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar por nombre, DNI, REPROCANN o nro socio…"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className="pl-9"
                />
              </div>
            }
            right={
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={filtroLegal}
                  onValueChange={(v) => setFiltroLegal(v as typeof filtroLegal)}
                >
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder="Estado legal" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos los socios</SelectItem>
                    <SelectItem value="alerta">REPROCANN por vencer / vencido</SelectItem>
                    <SelectItem value="vigente">REPROCANN vigente</SelectItem>
                    <SelectItem value="sin_reprocann">Sin REPROCANN cargado</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/dashboard/membresias">
                    Cuotas y planes
                    <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            }
          />

          {sociosFiltrados.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No hay socios para mostrar"
              description="Agregá tu primer socio o ajustá el filtro de búsqueda."
              action={
                <Button onClick={() => setNuevoSocioOpen(true)}>
                  <Plus className="mr-1.5 h-4 w-4" />
                  Alta rápida de socio
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {sociosFiltrados.map((s) => {
                const badge = reprocannBadge(s.reprocannEstado)
                return (
                  <Card key={s.clienteId}>
                    <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-semibold text-foreground">{s.nombre}</span>
                          {s.legal.nroSocio && (
                            <span className="font-mono text-xs text-muted-foreground">
                              #{s.legal.nroSocio}
                            </span>
                          )}
                          <StatusBadge variant={badge.variant}>{badge.label}</StatusBadge>
                          {s.membresia ? (
                            <StatusBadge
                              variant={s.membresia.estado === "activa" ? "success" : "warning"}
                            >
                              Cuota: {s.membresia.estado} ({s.membresia.planNombre})
                            </StatusBadge>
                          ) : (
                            <StatusBadge variant="neutral">Sin plan cuota</StatusBadge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span>DNI: {s.dni || "—"}</span>
                          <span>Tel: {s.telefono || "Sin teléfono"}</span>
                          <span>REPROCANN: {s.legal.reprocannCodigo || "Pendiente"}</span>
                          <span>
                            Vence: {fmtFecha(s.legal.reprocannVencimiento)}
                            {s.diasRestantes != null ? ` (${s.diasRestantes}d)` : ""}
                          </span>
                          <span>
                            Cupo mes:{" "}
                            <strong className="text-foreground">
                              {s.consumidoMesGr}g / {s.cupoMensualGr}g
                            </strong>
                          </span>
                          <span>
                            Legajo:{" "}
                            <strong className="text-foreground">{s.completitudLegalPct}%</strong>
                            {s.faltantesLegales.length > 0
                              ? ` (falta: ${s.faltantesLegales.join(", ")})`
                              : " completo"}
                          </span>
                        </div>
                      </div>

                      {/* Botones rápidos por socio */}
                      <div className="flex flex-wrap items-center gap-2">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="sm">
                              <MessageCircle className="mr-1.5 h-4 w-4" />
                              WhatsApp rápido
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() => abrirWhatsApp(s.whatsapp.cuota, s.nombre)}
                            >
                              Avisar cuota / aporte
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => abrirWhatsApp(s.whatsapp.reprocann, s.nombre)}
                            >
                              Recordar renovación REPROCANN
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => abrirWhatsApp(s.whatsapp.dispensa, s.nombre)}
                            >
                              Avisar cosecha / dispensa lista
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => abrirWhatsApp(s.whatsapp.general, s.nombre)}
                            >
                              Mensaje directo al socio
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>

                        <Button variant="outline" size="sm" onClick={() => abrirLegajo(s)}>
                          <Scale className="mr-1.5 h-4 w-4" />
                          Legajo legal
                        </Button>

                        <Button size="sm" onClick={() => abrirDispensa(s)}>
                          <Leaf className="mr-1.5 h-4 w-4" />
                          Dispensa
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>

        {/* ─── TAB 2: VENTAS, APORTES Y DISPENSAS ─── */}
        <TabsContent value="dispensas" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Dispensas registradas ({data.periodo})</CardTitle>
                  <CardDescription>Entregas a socios con control de cupo mensual.</CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/dashboard/caja">Abrir Caja</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {data.dispensasMes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Todavía no hay dispensas registradas este mes. Usá el botón &quot;Dispensa&quot; en la ficha de cualquier socio.
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {data.dispensasMes.map((d) => (
                      <div key={d.id} className="flex items-center justify-between py-2.5 text-sm">
                        <div>
                          <p className="font-medium text-foreground">
                            {d.socioNombre} — {d.cepa} ({d.gramos}g)
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {fmtFecha(d.fecha)}
                            {d.lote ? ` · Lote ${d.lote}` : ""}
                            {d.medioPago ? ` · ${d.medioPago}` : ""}
                          </p>
                        </div>
                        <span className="font-semibold tabular-nums">{fmtArs(d.aporteArs)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Ventas y comprobantes del mes</CardTitle>
                  <CardDescription>Facturación y cobros desde Ventas / POS.</CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/dashboard/pos">POS</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/dashboard/ventas">Ver todas</Link>
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {data.facturasMes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Sin comprobantes emitidos este mes.</p>
                ) : (
                  <div className="divide-y divide-border">
                    {data.facturasMes.map((f) => (
                      <div key={f.id} className="flex items-center justify-between py-2.5 text-sm">
                        <div>
                          <p className="font-medium text-foreground">
                            Comp. {f.tipo}-{f.numero} · {f.cliente}
                          </p>
                          <p className="text-xs text-muted-foreground">{fmtFecha(f.fecha)}</p>
                        </div>
                        <span className="font-semibold tabular-nums">{fmtArs(f.total)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ─── TAB 3: COMPRAS E INSUMOS ─── */}
        <TabsContent value="insumos" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Insumos de cultivo</CardTitle>
                  <CardDescription>Fertilizantes, sustratos, nutrientes y semillas.</CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/dashboard/agro/cannabis/insumos">
                      <FlaskConical className="mr-1.5 h-4 w-4" />
                      Gestionar insumos
                    </Link>
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {data.insumos.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Sin insumos cargados todavía. Cargá fertilizantes, sustratos y semillas desde Insumos.
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {data.insumos.map((i) => (
                      <div key={i.id} className="flex items-center justify-between py-2.5 text-sm">
                        <div>
                          <p className="font-medium text-foreground">
                            {i.nombre}{" "}
                            <span className="font-mono text-xs text-muted-foreground">({i.codigo})</span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {i.categoria} · Costo {fmtArs(i.costoUnitario)}/{i.unidad}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium tabular-nums">
                            {i.stockActual} {i.unidad}
                          </span>
                          <StatusBadge variant={i.bajoStock ? "warning" : "success"}>
                            {i.bajoStock ? "Bajo stock" : "OK"}
                          </StatusBadge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Compras del mes</CardTitle>
                  <CardDescription>Proveedores, insumos y gastos operativos del club.</CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/dashboard/compras">
                    <Package className="mr-1.5 h-4 w-4" />
                    Nueva compra
                  </Link>
                </Button>
              </CardHeader>
              <CardContent>
                {data.comprasMes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No hay compras registradas este mes.</p>
                ) : (
                  <div className="divide-y divide-border">
                    {data.comprasMes.map((c) => (
                      <div key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                        <div>
                          <p className="font-medium text-foreground">{c.proveedor}</p>
                          <p className="text-xs text-muted-foreground">
                            Comp. {c.numero} · {fmtFecha(c.fecha)}
                          </p>
                        </div>
                        <span className="font-semibold tabular-nums">{fmtArs(c.total)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ─── TAB 4: CULTIVO Y MARCO LEGAL ONG ─── */}
        <TabsContent value="cultivo" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Marco legal de la Asociación / ONG</CardTitle>
                  <CardDescription>Habilitación REPROCANN y cupos institucionales.</CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/dashboard/agro/cannabis">Editar en Cultivo</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Asociación / ONG</span>
                  <span className="font-medium">{data.perfilOng?.nombreOng || "Sin configurar"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Nro. REPROCANN ONG</span>
                  <span className="font-mono">{data.perfilOng?.reprocannNumero || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Vencimiento</span>
                  <span>{fmtFecha(data.perfilOng?.reprocannVencimiento)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cupo autorizado plantas</span>
                  <span>{data.perfilOng?.cupoPlantas ?? "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Responsable técnico</span>
                  <span>{data.perfilOng?.responsableTecnico || "—"}</span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Ciclos de cultivo activos</CardTitle>
                  <CardDescription>Salas, genéticas y etapa actual.</CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/dashboard/agro/cannabis/ciclos">Ver ciclos</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {data.ciclosActivos.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Sin ciclos activos. Creá salas, genéticas y ciclos desde Cultivo ONG.
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {data.ciclosActivos.map((c) => (
                      <div key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                        <div>
                          <p className="font-medium text-foreground">
                            {c.genetica} ({c.tipo}) · {c.sala}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Ciclo {c.numero} · {c.plantasActuales} plantas
                          </p>
                        </div>
                        <StatusBadge variant="info">{c.etapa}</StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* ─── MODAL: LEGAJO LEGAL DEL SOCIO ─── */}
      <Dialog open={Boolean(socioEditando)} onOpenChange={(o) => !o && setSocioEditando(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Legajo legal · {socioEditando?.nombre}</DialogTitle>
            <DialogDescription>
              Documentación REPROCANN, cupo mensual y vinculación con la ONG.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={guardarLegajo} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="nroSocio">Nro. de socio</Label>
                <Input
                  id="nroSocio"
                  value={legalForm.nroSocio}
                  onChange={(e) => setLegalForm((f) => ({ ...f, nroSocio: e.target.value }))}
                  placeholder="Ej. SOC-042"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reprocannCodigo">Código REPROCANN</Label>
                <Input
                  id="reprocannCodigo"
                  value={legalForm.reprocannCodigo}
                  onChange={(e) => setLegalForm((f) => ({ ...f, reprocannCodigo: e.target.value }))}
                  placeholder="Ej. REP-2026-88412"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reprocannVencimiento">Vencimiento REPROCANN</Label>
                <Input
                  id="reprocannVencimiento"
                  type="date"
                  value={legalForm.reprocannVencimiento}
                  onChange={(e) =>
                    setLegalForm((f) => ({ ...f, reprocannVencimiento: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cupoMensualGr">Cupo mensual (gramos)</Label>
                <Input
                  id="cupoMensualGr"
                  type="number"
                  min="1"
                  max="1000"
                  value={legalForm.cupoMensualGr}
                  onChange={(e) => setLegalForm((f) => ({ ...f, cupoMensualGr: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="medicoTratante">Médico tratante</Label>
                <Input
                  id="medicoTratante"
                  value={legalForm.medicoTratante}
                  onChange={(e) => setLegalForm((f) => ({ ...f, medicoTratante: e.target.value }))}
                  placeholder="Dr./Dra. + matrícula"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Vinculación ONG</Label>
                <Select
                  value={legalForm.vinculacionOng}
                  onValueChange={(v) =>
                    setLegalForm((f) => ({
                      ...f,
                      vinculacionOng: v as "vinculado" | "pendiente" | "rechazado",
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="vinculado">Vinculado</SelectItem>
                    <SelectItem value="pendiente">Pendiente</SelectItem>
                    <SelectItem value="rechazado">Rechazado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-xs font-medium text-muted-foreground">Checklist documental del socio</p>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={legalForm.dniVerificado}
                  onCheckedChange={(v) => setLegalForm((f) => ({ ...f, dniVerificado: Boolean(v) }))}
                />
                DNI verificado y archivado
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={legalForm.consentimientoFirmado}
                  onCheckedChange={(v) =>
                    setLegalForm((f) => ({ ...f, consentimientoFirmado: Boolean(v) }))
                  }
                />
                Consentimiento informado bilateral firmado
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={legalForm.actaIngresoFirmada}
                  onCheckedChange={(v) =>
                    setLegalForm((f) => ({ ...f, actaIngresoFirmada: Boolean(v) }))
                  }
                />
                Acta de adhesión / ingreso al club firmada
              </label>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="obsLegales">Observaciones legales</Label>
              <Textarea
                id="obsLegales"
                rows={2}
                value={legalForm.observacionesLegales}
                onChange={(e) =>
                  setLegalForm((f) => ({ ...f, observacionesLegales: e.target.value }))
                }
                placeholder="Notas de renovación, receta médica o expediente…"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSocioEditando(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingLegal}>
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                {savingLegal ? "Guardando…" : "Guardar legajo"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ─── MODAL: REGISTRAR DISPENSA / ENTREGA ─── */}
      <Dialog open={Boolean(socioDispensa)} onOpenChange={(o) => !o && setSocioDispensa(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar dispensa · {socioDispensa?.nombre}</DialogTitle>
            <DialogDescription>
              Cupo disponible este mes: <strong>{socioDispensa?.cupoDisponibleGr ?? 0}g</strong> de{" "}
              {socioDispensa?.cupoMensualGr ?? 40}g.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={guardarDispensa} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dispGramos">Gramos</Label>
                <Input
                  id="dispGramos"
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={dispensaForm.gramos}
                  onChange={(e) => setDispensaForm((f) => ({ ...f, gramos: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dispAporte">Aporte (ARS)</Label>
                <Input
                  id="dispAporte"
                  type="number"
                  min="0"
                  value={dispensaForm.aporteArs}
                  onChange={(e) => setDispensaForm((f) => ({ ...f, aporteArs: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dispCepa">Cepa / variedad</Label>
              <Input
                id="dispCepa"
                required
                placeholder="Ej. Charlotte CBD, Gorilla Glue…"
                value={dispensaForm.cepa}
                onChange={(e) => setDispensaForm((f) => ({ ...f, cepa: e.target.value }))}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dispLote">Lote / ciclo</Label>
                <Input
                  id="dispLote"
                  placeholder="Ej. CIC-2026-04"
                  value={dispensaForm.lote}
                  onChange={(e) => setDispensaForm((f) => ({ ...f, lote: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Medio de aporte</Label>
                <Select
                  value={dispensaForm.medioPago}
                  onValueChange={(v) => setDispensaForm((f) => ({ ...f, medioPago: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="efectivo">Efectivo</SelectItem>
                    <SelectItem value="transferencia">Transferencia</SelectItem>
                    <SelectItem value="mercadopago">Mercado Pago</SelectItem>
                    <SelectItem value="otro">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSocioDispensa(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingDispensa}>
                {savingDispensa ? "Registrando…" : "Confirmar dispensa"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ─── MODAL: ALTA RÁPIDA DE SOCIO ─── */}
      <Dialog open={nuevoSocioOpen} onOpenChange={setNuevoSocioOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nuevo socio del club</DialogTitle>
            <DialogDescription>
              Creá el socio y luego completá su legajo REPROCANN y cuota.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={crearSocioRapido} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="socioNombre">Nombre y apellido</Label>
              <Input
                id="socioNombre"
                required
                value={nuevoSocioForm.nombre}
                onChange={(e) => setNuevoSocioForm((f) => ({ ...f, nombre: e.target.value }))}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="socioDni">DNI</Label>
                <Input
                  id="socioDni"
                  value={nuevoSocioForm.dni}
                  onChange={(e) => setNuevoSocioForm((f) => ({ ...f, dni: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="socioTel">Celular (WhatsApp)</Label>
                <Input
                  id="socioTel"
                  placeholder="Ej. 3415551234"
                  value={nuevoSocioForm.telefono}
                  onChange={(e) => setNuevoSocioForm((f) => ({ ...f, telefono: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="socioEmail">Email</Label>
              <Input
                id="socioEmail"
                type="email"
                value={nuevoSocioForm.email}
                onChange={(e) => setNuevoSocioForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNuevoSocioOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingSocio}>
                {savingSocio ? "Creando…" : "Crear socio"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
