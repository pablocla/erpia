"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import {
  Plus,
  Car,
  DollarSign,
  TrendingUp,
  RefreshCw,
  Trash2,
  Edit,
  FileCheck2,
  Handshake,
  MessageCircle,
  Globe,
  Send,
  PauseCircle,
  PlayCircle,
  Printer,
  Users,
  AlertTriangle,
  ExternalLink,
  FileText,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { VehiculoFormDialog, type VehiculoData } from "@/components/concesionaria/vehiculo-form-dialog"
import { OperacionVentaDialog } from "@/components/concesionaria/operacion-venta-dialog"
import { UnidadDetalleDialog } from "@/components/concesionaria/unidad-detalle-dialog"
import { TasadorPanel } from "@/components/concesionaria/tasador-panel"
import { InfoGridComparador } from "@/components/concesionaria/infogrid-comparador"
import { authFetch } from "@/lib/stores"
import { buildWhatsAppDocumentoUrl } from "@/lib/concesionaria/documentos-legales"
import { redimensionarFoto } from "@/lib/concesionaria/foto-resize"
import { MAX_FOTOS_UNIDAD } from "@/lib/concesionaria/fotos-config"
import { useToast } from "@/hooks/use-toast"
import {
  buildWhatsAppFichaUrl,
  type FichaVehiculoMeta,
} from "@/lib/concesionaria/concesionaria-service"
import {
  LUCY_WA_TEMPLATES,
  buildLucyQuickReplyUrl,
  calcularLiquidacionConsignacion,
  calcularRankingVendedores,
  type LucyPlantillaKey,
} from "@/lib/concesionaria/infoauto-grid"

type VehiculoEnriquecido = {
  id: number
  patente: string
  marca: string
  modelo: string
  anio: number
  kilometros: number
  estado: string
  precioToma: number
  precioVenta: number
  consignacion: boolean
  observaciones?: string | null
  createdAt: string
  ficha: FichaVehiculoMeta
  gastos: Array<{ id: number; concepto: string; rubroGasto: string; monto: number; fecha: string }>
  gastosTotal: number
  costoTotal: number
  margenNeto: number
  margenPct: number
  diasEnStock: number
  alertaInmovilizado: boolean
  legajoScore: { completos: number; total: number; porcentaje: number; listoTransferir: boolean }
  consultasCount: number
  meli: FichaVehiculoMeta["meli"] | null
}

type ResumenConcesionaria = {
  empresa: { id: number; nombre: string; direccion?: string | null; telefono?: string | null } | null
  meliConectado: boolean
  kpis: {
    unidadesSalon: number
    unidadesTotalStock: number
    capitalInmovilizadoArs: number
    capitalInmovilizadoUsd: number
    gastosAlistamiento: number
    margenNetoProyectado: number
    publicadosMeli: number
    consultasPendientes: number
    tramitesPendientes: number
  }
  vehiculos: VehiculoEnriquecido[]
  operaciones: Array<{
    id: number
    vehiculoId: number
    vehiculoLabel: string
    patente: string
    tipo: string
    estado: string
    compradorNombre: string
    compradorDni?: string
    compradorTelefono?: string
    moneda: string
    precioCierre: number
    senaMonto: number
    vendedorNombre?: string
    comisionVendedorMonto: number
    permuta?: { patente: string; marca: string; modelo: string; anio: number; valorToma: number } | null
    notas?: string
    createdAt: string
  }>
  consultas: Array<{
    id: number
    vehiculoId: number | null
    vehiculoLabel?: string
    nombre: string
    telefono?: string
    canal: string
    vendedorAsignado?: string
    estado: string
    ofertaMonto: number
    proximoSeguimiento?: string
    seguimientoVencido: boolean
    notas?: string
    createdAt: string
  }>
}

type ColegaItem = {
  vehiculoId: number
  agenciaNombre: string
  agenciaTelefono?: string | null
  marca: string
  modelo: string
  version?: string
  anio: number
  kilometros: number
  combustible?: string
  transmision?: string
  moneda: string
  precioPublico: number
  precioColega: number | null
  whatsappUrl: string
}

const fmtArs = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })

const fmtPrecio = (n: number, moneda?: string) =>
  moneda === "USD" ? `USD ${Number(n || 0).toLocaleString("es-AR")}` : fmtArs(Number(n || 0))

const ESTADO_BADGE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  preparacion: "outline",
  salon: "default",
  reservado: "secondary",
  vendido: "destructive",
}

export default function ConcesionariaPage() {
  const { toast } = useToast()
  const [resumen, setResumen] = useState<ResumenConcesionaria | null>(null)
  const [redB2B, setRedB2B] = useState<ColegaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [estadoFilter, setEstadoFilter] = useState("todos")

  // Modals
  const [formOpen, setFormOpen] = useState(false)
  const [editingVehiculo, setEditingVehiculo] = useState<VehiculoData | undefined>()
  const [operacionVehiculo, setOperacionVehiculo] = useState<VehiculoEnriquecido | null>(null)
  const [detalleVehiculo, setDetalleVehiculo] = useState<VehiculoEnriquecido | null>(null)

  // MeLi state
  const [listingType, setListingType] = useState("gold_special")
  const [meliBusyId, setMeliBusyId] = useState<number | null>(null)
  const [syncingSalon, setSyncingSalon] = useState(false)

  // CRM Lucy quick form
  const [leadNombre, setLeadNombre] = useState("")
  const [leadTel, setLeadTel] = useState("")
  const [leadCanal, setLeadCanal] = useState("whatsapp")
  const [leadVehiculoId, setLeadVehiculoId] = useState<string>("none")
  const [leadVendedor, setLeadVendedor] = useState("")
  const [savingLead, setSavingLead] = useState(false)
  const [tasadorPreset, setTasadorPreset] = useState<{
    marca: string
    modelo: string
    anio: number
    valorInfoAuto?: number
    nonce: number
  } | null>(null)

  const cargar = useCallback(async () => {
    setLoading(true)
    try {
      const [resResumen, resB2B] = await Promise.all([
        authFetch("/api/concesionaria/resumen"),
        authFetch("/api/concesionaria/red-b2b"),
      ])
      if (resResumen.ok) {
        const data = (await resResumen.json()) as ResumenConcesionaria
        setResumen(data)
        setDetalleVehiculo((prev) =>
          prev ? data.vehiculos.find((v) => v.id === prev.id) ?? null : null,
        )
      }
      if (resB2B.ok) {
        const b2b = (await resB2B.json()) as { items?: ColegaItem[] }
        setRedB2B(b2b.items ?? [])
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  async function descargarPdf(url: string, filename: string) {
    const res = await authFetch(url)
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      toast({ title: "No se pudo generar el PDF", description: err.error, variant: "destructive" })
      return
    }
    const blob = await res.blob()
    const href = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = href
    a.download = filename
    a.click()
    URL.revokeObjectURL(href)
  }

  async function subirFotos(vehiculoId: number, archivos: File[]): Promise<string[]> {
    const urls: string[] = []
    for (const archivo of archivos) {
      try {
        const blob = await redimensionarFoto(archivo)
        const res = await authFetch(`/api/concesionaria/vehiculos/${vehiculoId}/fotos`, {
          method: "POST",
          headers: { "Content-Type": blob.type || "image/jpeg" },
          body: blob,
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || "No se pudo subir la foto")
        urls.push(body.url as string)
      } catch (e) {
        toast({
          title: "Una foto no se subió",
          description: e instanceof Error ? e.message : undefined,
          variant: "destructive",
        })
      }
    }
    return urls
  }

  async function handleSaveVehiculo(data: VehiculoData, nuevasFotos: File[] = []) {
    const isEdit = Boolean(data.id)
    const url = isEdit ? `/api/concesionaria/vehiculos/${data.id}` : "/api/concesionaria/vehiculos"
    const method = isEdit ? "PUT" : "POST"

    const res = await authFetch(url, {
      method,
      body: JSON.stringify({
        patente: data.patente,
        marca: data.marca,
        modelo: data.modelo,
        anio: data.anio,
        kilometros: data.kilometros,
        estado: data.estado,
        precioToma: data.precioToma,
        precioVenta: data.precioVenta,
        consignacion: data.consignacion,
        observaciones: data.observaciones,
      }),
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      toast({ title: "Error", description: err.error || "No se pudo guardar", variant: "destructive" })
      throw new Error(err.error)
    }

    const saved = (await res.json()) as { id: number }
    if (saved?.id && data.ficha) {
      const subidas = nuevasFotos.length > 0 ? await subirFotos(saved.id, nuevasFotos) : []
      const fotos = [...(data.ficha.fotos ?? []), ...subidas].slice(0, MAX_FOTOS_UNIDAD)

      await authFetch(`/api/concesionaria/vehiculos/${saved.id}/ficha`, {
        method: "PUT",
        body: JSON.stringify({
          version: data.ficha.version || undefined,
          color: data.ficha.color || undefined,
          combustible: data.ficha.combustible || "Nafta",
          transmision: data.ficha.transmision || "Manual",
          puertas: data.ficha.puertas ? Number(data.ficha.puertas) : 5,
          moneda: data.ficha.moneda === "USD" ? "USD" : "ARS",
          precioTomaUsd: data.ficha.precioTomaUsd ? Number(data.ficha.precioTomaUsd) : undefined,
          precioVentaUsd: data.ficha.precioVentaUsd ? Number(data.ficha.precioVentaUsd) : undefined,
          valorInfoAuto: data.ficha.valorInfoAuto ? Number(data.ficha.valorInfoAuto) : undefined,
          fotos,
          compartirRedB2B: Boolean(data.ficha.compartirRedB2B),
          precioColega: data.ficha.precioColega ? Number(data.ficha.precioColega) : undefined,
          consignanteNombre: data.ficha.consignanteNombre || undefined,
          consignanteTelefono: data.ficha.consignanteTelefono || undefined,
          consignanteDni: data.ficha.consignanteDni || undefined,
          comisionPct: data.ficha.comisionPct ? Number(data.ficha.comisionPct) : undefined,
          consignacionPlazoDias: data.ficha.consignacionPlazoDias ? Number(data.ficha.consignacionPlazoDias) : undefined,
          precioMinimo: data.ficha.precioMinimo ? Number(data.ficha.precioMinimo) : undefined,
          gastosACargo: data.ficha.gastosACargo || undefined,
          motor: data.ficha.motor || undefined,
          chasis: data.ficha.chasis || undefined,
          legajo: data.ficha.legajo,
        }),
      })
    }

    toast({ title: "Vehículo y ficha guardados" })
    await cargar()
  }

  async function handleDelete(id: number) {
    if (!confirm("¿Seguro que querés eliminar este vehículo?")) return
    const res = await authFetch(`/api/concesionaria/vehiculos/${id}`, { method: "DELETE" })
    if (res.ok) {
      toast({ title: "Vehículo eliminado" })
      await cargar()
    }
  }

  async function handleMeliAction(
    vehiculoId: number,
    action: "publish" | "pause" | "activate",
  ) {
    setMeliBusyId(vehiculoId)
    try {
      const res = await authFetch(`/api/concesionaria/vehiculos/${vehiculoId}/meli`, {
        method: "POST",
        body: JSON.stringify({ action, listingType }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast({
          title:
            json.code === "MERCADO_LIBRE_NO_CONFIGURADO"
              ? "Falta conectar Mercado Libre"
              : "Error en Mercado Libre",
          description: json.error || "No se pudo publicar.",
          variant: "destructive",
        })
        return
      }
      toast({
        title:
          action === "publish"
            ? "Publicado en Mercado Libre Autos"
            : action === "pause"
              ? "Publicación pausada"
              : "Publicación reactivada",
        description: json.meli?.itemId ? `ID ${json.meli.itemId}` : undefined,
      })
      await cargar()
    } finally {
      setMeliBusyId(null)
    }
  }

  async function handleSyncSalonMeli() {
    setSyncingSalon(true)
    try {
      const res = await authFetch("/api/concesionaria/meli/sync-salon", {
        method: "POST",
        body: JSON.stringify({ listingType }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast({
          title: "No se pudo sincronizar con Mercado Libre",
          description: json.error,
          variant: "destructive",
        })
        return
      }
      toast({
        title: "Sincronización MeLi Autos completa",
        description: `${json.publicados} nuevos · ${json.actualizados} actualizados${json.errores?.length ? ` · ${json.errores.length} con error` : ""}`,
      })
      await cargar()
    } finally {
      setSyncingSalon(false)
    }
  }

  async function handleCrearLead(e: React.FormEvent) {
    e.preventDefault()
    setSavingLead(true)
    try {
      const res = await authFetch("/api/concesionaria/consultas", {
        method: "POST",
        body: JSON.stringify({
          nombre: leadNombre,
          telefono: leadTel || undefined,
          canal: leadCanal,
          vehiculoId: leadVehiculoId !== "none" ? Number(leadVehiculoId) : null,
          vendedorAsignado: leadVendedor || undefined,
          proximoSeguimiento: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
        }),
      })
      if (res.ok) {
        setLeadNombre("")
        setLeadTel("")
        toast({ title: "Consulta registrada en CRM" })
        await cargar()
      }
    } finally {
      setSavingLead(false)
    }
  }

  async function handleEstadoLead(id: number, estado: string) {
    const res = await authFetch("/api/concesionaria/consultas", {
      method: "PATCH",
      body: JSON.stringify({ id, estado }),
    })
    if (res.ok) {
      await cargar()
    }
  }

  function imprimirBoleto(op: ResumenConcesionaria["operaciones"][number]) {
    const win = window.open("", "_blank", "width=760,height=840")
    if (!win) return
    const agencia = resumen?.empresa?.nombre ?? "Agencia Automotor"
    win.document.write(`
      <html>
        <head>
          <title>Boleto ${op.tipo.toUpperCase()} - ${op.patente}</title>
          <style>
            body { font-family: system-ui, sans-serif; padding: 32px; color: #111; line-height: 1.5; }
            h1 { font-size: 20px; margin: 0 0 4px; }
            .meta { color: #555; font-size: 13px; margin-bottom: 24px; }
            .box { border: 1px solid #ddd; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
            .row { display: flex; justify-content: space-between; margin: 6px 0; font-size: 14px; }
            .sign { display: flex; justify-content: space-between; margin-top: 64px; gap: 32px; }
            .sign div { flex: 1; border-top: 1px solid #333; padding-top: 8px; text-align: center; font-size: 12px; }
          </style>
        </head>
        <body>
          <h1>${agencia} — ${op.tipo === "reserva" ? "CONSTANCIA DE RESERVA / SEÑA" : "BOLETO DE COMPRAVENTA"}</h1>
          <div class="meta">Fecha: ${new Date(op.createdAt).toLocaleDateString("es-AR")} · Operación #${op.id}</div>
          <div class="box">
            <div class="row"><strong>Unidad:</strong><span>${op.vehiculoLabel}</span></div>
            <div class="row"><strong>Comprador:</strong><span>${op.compradorNombre} ${op.compradorDni ? `(DNI/CUIT ${op.compradorDni})` : ""}</span></div>
            ${op.compradorTelefono ? `<div class="row"><strong>Teléfono:</strong><span>${op.compradorTelefono}</span></div>` : ""}
            <div class="row"><strong>Precio acordado:</strong><span>${fmtPrecio(op.precioCierre, op.moneda)}</span></div>
            ${op.senaMonto ? `<div class="row"><strong>Seña entregada:</strong><span>${fmtPrecio(op.senaMonto, op.moneda)}</span></div>` : ""}
            ${op.permuta ? `<div class="row"><strong>Permuta tomada:</strong><span>${op.permuta.marca} ${op.permuta.modelo} ${op.permuta.anio} (${op.permuta.patente}) — Toma: ${fmtArs(op.permuta.valorToma)}</span></div>` : ""}
            ${op.notas ? `<div class="row"><strong>Condiciones:</strong><span>${op.notas}</span></div>` : ""}
          </div>
          <div class="sign">
            <div>Firma Vendedor (${op.vendedorNombre || agencia})</div>
            <div>Firma Comprador (${op.compradorNombre})</div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `)
    win.document.close()
  }

  function imprimirLiquidacion(
    op: ResumenConcesionaria["operaciones"][number],
    vehiculo: VehiculoEnriquecido,
  ) {
    const win = window.open("", "_blank", "width=760,height=720")
    if (!win) return
    const agencia = resumen?.empresa?.nombre ?? "Agencia Automotor"
    const liq = calcularLiquidacionConsignacion({
      precioVenta: op.precioCierre,
      comisionPct: vehiculo.ficha.comisionPct ?? 5,
      comisionFija: vehiculo.ficha.comisionFija,
      gastosUnidad: vehiculo.gastosTotal,
    })
    win.document.write(`
      <html>
        <head>
          <title>Liquidación Consignante - ${vehiculo.patente}</title>
          <style>
            body { font-family: system-ui, sans-serif; padding: 32px; color: #111; line-height: 1.5; }
            h1 { font-size: 20px; margin: 0 0 4px; }
            .meta { color: #555; font-size: 13px; margin-bottom: 20px; }
            .box { border: 1px solid #ddd; border-radius: 8px; padding: 16px; }
            .row { display: flex; justify-content: space-between; margin: 8px 0; font-size: 14px; }
            .total { border-top: 2px solid #111; padding-top: 10px; margin-top: 12px; font-weight: 700; font-size: 16px; }
          </style>
        </head>
        <body>
          <h1>${agencia} — LIQUIDACIÓN AL CONSIGNANTE</h1>
          <div class="meta">Unidad: ${op.vehiculoLabel} · Consignante: ${vehiculo.ficha.consignanteNombre || "Propietario"}</div>
          <div class="box">
            <div class="row"><span>Precio de venta cerrado</span><span>${fmtPrecio(liq.precioVenta, op.moneda)}</span></div>
            <div class="row"><span>(-) Comisión agencia (${vehiculo.ficha.comisionPct ?? 5}%)</span><span>-${fmtPrecio(liq.comisionAgencia, op.moneda)}</span></div>
            <div class="row"><span>(-) Gastos de alistamiento / gestoría</span><span>-${fmtArs(liq.gastosUnidad)}</span></div>
            <div class="row total"><span>Neto a rendir al consignante</span><span>${fmtPrecio(liq.netoConsignante, op.moneda)}</span></div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `)
    win.document.close()
  }

  const vehiculos = resumen?.vehiculos ?? []
  const tramitesPorVencer = vehiculos.filter((v) => {
    if (v.estado === "vendido") return false
    const limit = v.ficha.legajo.fechaLimiteTransferencia
    if (!limit) return false
    const diffDias = (new Date(limit).getTime() - Date.now()) / 86_400_000
    return diffDias <= 5 && v.ficha.legajo.estadoTransferencia !== "transferido"
  })

  const vehiculosFiltrados = vehiculos.filter((v) => {
    const matchEstado =
      estadoFilter === "todos"
        ? true
        : estadoFilter === "tramites"
          ? v.estado !== "vendido" && v.legajoScore.completos < 8
          : v.estado === estadoFilter
    const q = search.trim().toLowerCase()
    const matchSearch =
      !q ||
      v.patente.toLowerCase().includes(q) ||
      v.marca.toLowerCase().includes(q) ||
      v.modelo.toLowerCase().includes(q)
    return matchEstado && matchSearch
  })

  const rankingVendedores = calcularRankingVendedores(resumen?.operaciones ?? [])

  const kpis = resumen?.kpis
  const empresaId = resumen?.empresa?.id

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Agencia Automotor · Gestión Integral</h1>
          <p className="text-sm text-muted-foreground">
            Flota USD/ARS, legajo 08, gastos por unidad, CRM de consultas, tasador y Mercado Libre Autos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {empresaId && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/agencia/${empresaId}`} target="_blank">
                <Globe className="h-4 w-4 mr-1.5" />
                Ver vitrina pública
              </Link>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void cargar()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingVehiculo(undefined)
              setFormOpen(true)
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Ingresar vehículo
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Car className="h-3.5 w-3.5" /> En salón
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {kpis?.unidadesSalon ?? 0}
            <span className="text-xs font-normal text-muted-foreground ml-1">
              / {kpis?.unidadesTotalStock ?? 0}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground flex items-center gap-1.5">
              <DollarSign className="h-3.5 w-3.5" /> Capital Inmovilizado
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold text-amber-600">{fmtArs(kpis?.capitalInmovilizadoArs ?? 0)}</div>
            {(kpis?.capitalInmovilizadoUsd ?? 0) > 0 && (
              <p className="text-xs text-muted-foreground">
                + USD {kpis?.capitalInmovilizadoUsd.toLocaleString("es-AR")}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5" /> Margen neto real
            </CardTitle>
          </CardHeader>
          <CardContent className="text-lg font-bold text-emerald-600">
            {fmtArs(kpis?.margenNetoProyectado ?? 0)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> Consultas CRM
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{kpis?.consultasPendientes ?? 0}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Send className="h-3.5 w-3.5" /> En Mercado Libre
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-2xl font-bold">{kpis?.publicadosMeli ?? 0}</span>
            <Badge variant={resumen?.meliConectado ? "default" : "outline"} className="text-[10px]">
              {resumen?.meliConectado ? "OAuth OK" : "Sin vincular"}
            </Badge>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="flota" className="space-y-4">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="flota">Flota & Gestoría</TabsTrigger>
          <TabsTrigger value="consultas">CRM Consultas ({resumen?.consultas.length ?? 0})</TabsTrigger>
          <TabsTrigger value="tasador">Tasador (InfoAuto / MeLi)</TabsTrigger>
          <TabsTrigger value="operaciones">Operaciones & Permutas ({resumen?.operaciones.length ?? 0})</TabsTrigger>
          <TabsTrigger value="meli">MeLi Autos & Red B2B</TabsTrigger>
        </TabsList>

        {/* TAB 1: FLOTA */}
        <TabsContent value="flota" className="space-y-4">
          <div className="flex flex-wrap gap-2 items-center">
            <Input
              placeholder="Buscar patente, marca o modelo..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-xs"
            />
            <Select value={estadoFilter} onValueChange={setEstadoFilter}>
              <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los estados</SelectItem>
                <SelectItem value="salon">En Salón</SelectItem>
                <SelectItem value="preparacion">En Preparación</SelectItem>
                <SelectItem value="reservado">Reservados</SelectItem>
                <SelectItem value="vendido">Vendidos</SelectItem>
                <SelectItem value="tramites">Trámites pendientes (&lt;8/8)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {tramitesPorVencer.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                <strong>Gestoría:</strong> {tramitesPorVencer.length} unidad(es) con transferencia por vencer o vencida (
                {tramitesPorVencer.map((v) => v.patente).join(", ")}).
              </span>
            </div>
          )}

          <Card>
            <CardContent className="p-0">
              {vehiculosFiltrados.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground space-y-3">
                  <Car className="mx-auto h-10 w-10 opacity-40" />
                  <p className="text-sm">No hay vehículos con ese filtro.</p>
                  <Button variant="outline" size="sm" onClick={() => setFormOpen(true)}>
                    Ingresar vehículo
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th className="py-3 px-4">Unidad</th>
                        <th className="py-3 px-3">Patente / Días</th>
                        <th className="py-3 px-3">Estado</th>
                        <th className="py-3 px-3">Legajo 08</th>
                        <th className="py-3 px-3 text-right">Venta</th>
                        <th className="py-3 px-3 text-right">Margen neto</th>
                        <th className="py-3 px-3">MeLi Autos</th>
                        <th className="py-3 px-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vehiculosFiltrados.map((v) => {
                        const publicUrl =
                          typeof window !== "undefined" && empresaId
                            ? `${window.location.origin}/agencia/${empresaId}`
                            : undefined
                        const waUrl = buildWhatsAppFichaUrl({
                          agenciaNombre: resumen?.empresa?.nombre ?? "Agencia",
                          vehiculo: v,
                          ficha: v.ficha,
                          publicUrl,
                        })
                        const opVenta = (resumen?.operaciones ?? []).find(
                          (o) => o.vehiculoId === v.id && o.tipo === "venta",
                        )
                        const editPayload: VehiculoData = {
                          id: v.id,
                          patente: v.patente,
                          marca: v.marca,
                          modelo: v.modelo,
                          anio: v.anio,
                          kilometros: v.kilometros,
                          estado: v.estado,
                          precioToma: v.precioToma,
                          precioVenta: v.precioVenta,
                          consignacion: v.consignacion,
                          observaciones: v.observaciones ?? "",
                          ficha: { ...v.ficha },
                        }

                        return (
                          <tr key={v.id} className="border-b hover:bg-muted/30">
                            <td className="py-3 px-4">
                              <div className="font-medium">
                                {v.marca} {v.modelo} {v.ficha.version ?? ""}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {v.anio} · {v.kilometros.toLocaleString("es-AR")} km · {v.ficha.combustible} · {v.ficha.transmision}
                                {v.consignacion && <Badge variant="outline" className="ml-1.5 text-[10px] h-4">Consignación</Badge>}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-mono font-semibold text-xs">{v.patente}</div>
                              <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                                <span>{v.diasEnStock}d</span>
                                {v.alertaInmovilizado && (
                                  <Badge variant="destructive" className="text-[9px] h-4 px-1">
                                    &gt;60d
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <Badge variant={ESTADO_BADGE[v.estado] ?? "outline"} className="capitalize text-xs">
                                {v.estado}
                              </Badge>
                            </td>
                            <td className="py-3 px-3">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs gap-1"
                                onClick={() => setDetalleVehiculo(v)}
                              >
                                <FileCheck2 className="h-3.5 w-3.5" />
                                <span>
                                  {v.legajoScore.completos}/{v.legajoScore.total}
                                </span>
                              </Button>
                            </td>
                            <td className="py-3 px-3 text-right font-semibold">
                              {fmtPrecio(
                                v.ficha.moneda === "USD" ? (v.ficha.precioVentaUsd ?? v.precioVenta) : v.precioVenta,
                                v.ficha.moneda,
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <div className={`font-semibold ${v.margenNeto >= 0 ? "text-emerald-600" : "text-destructive"}`}>
                                {fmtArs(v.margenNeto)}
                              </div>
                              {v.gastosTotal > 0 && (
                                <div className="text-[10px] text-muted-foreground">
                                  -{fmtArs(v.gastosTotal)} gastos
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1">
                                {v.meli?.itemId ? (
                                  <>
                                    <Badge
                                      variant={v.meli.status === "active" ? "default" : "secondary"}
                                      className="text-[10px]"
                                    >
                                      {v.meli.status === "active" ? "Publicado" : "Pausado"}
                                    </Badge>
                                    {v.meli.status === "active" ? (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        title="Pausar en Mercado Libre"
                                        disabled={meliBusyId === v.id}
                                        onClick={() => void handleMeliAction(v.id, "pause")}
                                      >
                                        <PauseCircle className="h-3.5 w-3.5" />
                                      </Button>
                                    ) : (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        title="Reactivar en Mercado Libre"
                                        disabled={meliBusyId === v.id}
                                        onClick={() => void handleMeliAction(v.id, "activate")}
                                      >
                                        <PlayCircle className="h-3.5 w-3.5" />
                                      </Button>
                                    )}
                                  </>
                                ) : (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs gap-1"
                                    disabled={meliBusyId === v.id}
                                    onClick={() => void handleMeliAction(v.id, "publish")}
                                  >
                                    <Send className="h-3 w-3" />
                                    {meliBusyId === v.id ? "..." : "Publicar"}
                                  </Button>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                              {v.estado !== "vendido" && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xs gap-1"
                                  onClick={() => setOperacionVehiculo(v)}
                                >
                                  <Handshake className="h-3.5 w-3.5" />
                                  Vender
                                </Button>
                              )}
                              {v.consignacion && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    title="Contrato de consignación (PDF)"
                                    onClick={() =>
                                      void descargarPdf(
                                        `/api/concesionaria/vehiculos/${v.id}/pdf-consignacion`,
                                        `consignacion-${v.patente}.pdf`,
                                      )
                                    }
                                  >
                                    <FileText className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" asChild title="Avisar al consignante por WhatsApp">
                                    <a
                                      href={buildWhatsAppDocumentoUrl({
                                        telefono: v.ficha.consignanteTelefono,
                                        texto: `Hola ${v.ficha.consignanteNombre || ""}! Te paso el contrato de consignación de tu ${v.marca} ${v.modelo} (${v.patente}) de ${resumen?.empresa?.nombre ?? "la agencia"}. Lo adjunto en PDF para que lo revises y lo firmemos.`,
                                      })}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5 text-sky-600" />
                                    </a>
                                  </Button>
                                </>
                              )}
                              {opVenta && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    title="Boleto de compraventa (PDF)"
                                    onClick={() =>
                                      void descargarPdf(
                                        `/api/concesionaria/vehiculos/${v.id}/pdf-boleto`,
                                        `boleto-${v.patente}.pdf`,
                                      )
                                    }
                                  >
                                    <FileText className="h-3.5 w-3.5 text-amber-600" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" asChild title="Enviar boleto al comprador por WhatsApp">
                                    <a
                                      href={buildWhatsAppDocumentoUrl({
                                        telefono: opVenta.compradorTelefono,
                                        texto: `Hola ${opVenta.compradorNombre}! Te paso el boleto de compraventa del ${v.marca} ${v.modelo} (${v.patente}) de ${resumen?.empresa?.nombre ?? "la agencia"}. Lo adjunto en PDF para que lo revises y lo firmemos.`,
                                      })}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5 text-amber-600" />
                                    </a>
                                  </Button>
                                </>
                              )}
                              <Button variant="ghost" size="icon" className="h-7 w-7" asChild title="Compartir ficha por WhatsApp">
                                <a href={waUrl} target="_blank" rel="noopener noreferrer">
                                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                                </a>
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => {
                                  setEditingVehiculo(editPayload)
                                  setFormOpen(true)
                                }}
                              >
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive"
                                onClick={() => void handleDelete(v.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: CRM CONSULTAS ESTILO LUCY */}
        <TabsContent value="consultas" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Registrar consulta entrante</CardTitle>
              <CardDescription>
                Centralizá leads de WhatsApp, Mercado Libre, Instagram o salón con vendedor asignado y alerta de seguimiento.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCrearLead} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
                <Input
                  required
                  placeholder="Nombre del interesado *"
                  value={leadNombre}
                  onChange={(e) => setLeadNombre(e.target.value)}
                />
                <Input
                  placeholder="Teléfono / WA"
                  value={leadTel}
                  onChange={(e) => setLeadTel(e.target.value)}
                />
                <Select value={leadCanal} onValueChange={setLeadCanal}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="mercadolibre">Mercado Libre</SelectItem>
                    <SelectItem value="instagram">Instagram</SelectItem>
                    <SelectItem value="salon">Salón</SelectItem>
                    <SelectItem value="telefono">Teléfono</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={leadVehiculoId} onValueChange={setLeadVehiculoId}>
                  <SelectTrigger><SelectValue placeholder="Unidad" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Consulta general</SelectItem>
                    {vehiculos.filter((v) => v.estado !== "vendido").map((v) => (
                      <SelectItem key={v.id} value={String(v.id)}>
                        {v.marca} {v.modelo} ({v.patente})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  placeholder="Vendedor asignado"
                  value={leadVendedor}
                  onChange={(e) => setLeadVendedor(e.target.value)}
                />
                <Button type="submit" disabled={savingLead}>
                  {savingLead ? "Guardando..." : "Cargar lead"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              {(resumen?.consultas ?? []).length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  Todavía no hay consultas registradas.
                </div>
              ) : (
                <div className="divide-y">
                  {resumen?.consultas.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{c.nombre}</span>
                          <Badge variant="outline" className="text-[10px]">{c.canal}</Badge>
                          {c.seguimientoVencido && (
                            <Badge variant="destructive" className="text-[10px] gap-1">
                              <AlertTriangle className="h-3 w-3" /> Seguimiento vencido
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {c.vehiculoLabel ?? "Consulta general"}
                          {c.vendedorAsignado ? ` · Vendedor: ${c.vendedorAsignado}` : ""}
                          {c.notas ? ` · ${c.notas}` : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(Object.keys(LUCY_WA_TEMPLATES) as LucyPlantillaKey[]).map((key) => (
                          <Button
                            key={key}
                            variant="outline"
                            size="sm"
                            className="h-7 text-[11px] gap-1"
                            asChild
                          >
                            <a
                              href={buildLucyQuickReplyUrl({
                                plantilla: key,
                                telefono: c.telefono,
                                clienteNombre: c.nombre,
                                agenciaNombre: resumen?.empresa?.nombre ?? "Agencia",
                                vehiculoLabel: c.vehiculoLabel,
                                vitrinaUrl:
                                  typeof window !== "undefined" && empresaId
                                    ? `${window.location.origin}/agencia/${empresaId}`
                                    : undefined,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MessageCircle className="h-3 w-3 text-emerald-600" />
                              {LUCY_WA_TEMPLATES[key].label}
                            </a>
                          </Button>
                        ))}
                        <Select
                          value={c.estado}
                          onValueChange={(v) => void handleEstadoLead(c.id, v)}
                        >
                          <SelectTrigger className="w-36 h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="nuevo">Nuevo</SelectItem>
                            <SelectItem value="contactado">Contactado</SelectItem>
                            <SelectItem value="test_drive">Test drive</SelectItem>
                            <SelectItem value="negociando">Negociando</SelectItem>
                            <SelectItem value="cerrado">Cerrado</SelectItem>
                            <SelectItem value="perdido">Perdido</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: TASADOR */}
        <TabsContent value="tasador" className="space-y-6">
          <TasadorPanel
            externalPreset={tasadorPreset}
            onUsarEnIngreso={(preset) => {
              setEditingVehiculo({
                patente: "",
                marca: preset.marca,
                modelo: preset.modelo,
                anio: preset.anio,
                kilometros: preset.kilometros,
                estado: "preparacion",
                precioToma: preset.precioToma,
                precioVenta: preset.precioVenta,
                consignacion: false,
                ficha: {
                  moneda: preset.moneda,
                  precioTomaUsd: preset.moneda === "USD" ? preset.precioToma : "",
                  precioVentaUsd: preset.moneda === "USD" ? preset.precioVenta : "",
                  valorInfoAuto: preset.valorInfoAuto ?? "",
                  compartirRedB2B: true,
                },
              })
              setFormOpen(true)
            }}
          />
          <InfoGridComparador
            vehiculos={vehiculos}
            onCotejarMeli={(p) =>
              setTasadorPreset({ ...p, nonce: Date.now() })
            }
          />
        </TabsContent>

        {/* TAB 4: OPERACIONES & PERMUTAS */}
        <TabsContent value="operaciones" className="space-y-4">
          {rankingVendedores.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Ranking de Vendedores y Comisiones</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-3">
                {rankingVendedores.map((r) => (
                  <div key={r.vendedor} className="rounded-lg border p-3 text-xs flex justify-between items-center">
                    <div>
                      <p className="font-semibold">{r.vendedor}</p>
                      <p className="text-muted-foreground">{r.ventas} venta(s)</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{fmtArs(r.volumenTotal)}</p>
                      <p className="text-emerald-600">Com: {fmtArs(r.comisionesTotal)}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardContent className="p-0">
              {(resumen?.operaciones ?? []).length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  Todavía no cerraste ventas o reservas. Usá el botón &quot;Vender&quot; desde la flota.
                </div>
              ) : (
                <div className="divide-y">
                  {resumen?.operaciones.map((op) => {
                    const vRel = vehiculos.find((v) => v.id === op.vehiculoId)
                    return (
                      <div key={op.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Badge variant={op.tipo === "venta" ? "default" : "secondary"}>
                              {op.tipo === "venta" ? "Venta" : "Reserva"}
                            </Badge>
                            <span className="font-semibold">{op.vehiculoLabel}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Comprador: {op.compradorNombre} · Cierre: {fmtPrecio(op.precioCierre, op.moneda)}
                            {op.vendedorNombre ? ` · Vendedor: ${op.vendedorNombre} (Com: ${fmtArs(op.comisionVendedorMonto)})` : ""}
                          </p>
                          {op.permuta && (
                            <p className="text-xs text-amber-700 dark:text-amber-400">
                              Permuta tomada: {op.permuta.marca} {op.permuta.modelo} {op.permuta.anio} ({op.permuta.patente}) — Toma {fmtArs(op.permuta.valorToma)}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {vRel?.consignacion && op.tipo === "venta" && (
                            <Button variant="outline" size="sm" onClick={() => imprimirLiquidacion(op, vRel)}>
                              Liquidación consignante
                            </Button>
                          )}
                          <Button variant="outline" size="sm" onClick={() => imprimirBoleto(op)}>
                            <Printer className="h-3.5 w-3.5 mr-1.5" />
                            Imprimir boleto
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: MELI AUTOS & RED B2B */}
        <TabsContent value="meli" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Publicación Automática en Mercado Libre Autos (MLA1744)</CardTitle>
                  <CardDescription>
                    Sincronizá tus autos en salón directo a tu cuenta de Mercado Libre y pausá automáticamente al vender.
                  </CardDescription>
                </div>
                {!resumen?.meliConectado ? (
                  <Button asChild size="sm">
                    <Link href="/dashboard/integraciones">Conectar Mercado Libre (OAuth)</Link>
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Select value={listingType} onValueChange={setListingType}>
                      <SelectTrigger className="w-40 h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gold_special">Oro Premium</SelectItem>
                        <SelectItem value="silver">Plata</SelectItem>
                        <SelectItem value="bronze">Bronce</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button size="sm" disabled={syncingSalon} onClick={() => void handleSyncSalonMeli()}>
                      <Send className="h-3.5 w-3.5 mr-1.5" />
                      {syncingSalon ? "Publicando..." : "Publicar todo el salón"}
                    </Button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {vehiculos.filter((v) => v.meli?.itemId).map((v) => (
                <div key={v.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold">{v.marca} {v.modelo} ({v.patente})</span>
                    <span className="text-muted-foreground ml-2">ID: {v.meli?.itemId}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={v.meli?.status === "active" ? "default" : "secondary"}>
                      {v.meli?.status}
                    </Badge>
                    {v.meli?.permalink && (
                      <a
                        href={v.meli.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline inline-flex items-center gap-1"
                      >
                        Abrir aviso <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Red Colaborativa B2B de Colegas</CardTitle>
              <CardDescription>
                Unidades compartidas por otras agencias Claver con precio colega para operaciones compartidas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {redB2B.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  Aún no hay unidades publicadas por otras agencias en la red.
                </p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {redB2B.map((item) => (
                    <div key={item.vehiculoId} className="rounded-lg border p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">
                          {item.marca} {item.modelo} {item.version ?? ""} ({item.anio})
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {item.agenciaNombre} · {item.kilometros.toLocaleString("es-AR")} km · {item.transmision}
                        </p>
                        <p className="text-xs font-medium mt-1">
                          Público: {fmtPrecio(item.precioPublico, item.moneda)}
                          {item.precioColega ? ` · Colega: ${fmtPrecio(item.precioColega, item.moneda)}` : ""}
                        </p>
                      </div>
                      <Button variant="outline" size="sm" asChild>
                        <a href={item.whatsappUrl} target="_blank" rel="noopener noreferrer">
                          <MessageCircle className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                          Pedir
                        </a>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <VehiculoFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={editingVehiculo}
        onSave={handleSaveVehiculo}
      />

      <OperacionVentaDialog
        open={Boolean(operacionVehiculo)}
        onOpenChange={(open) => {
          if (!open) setOperacionVehiculo(null)
        }}
        vehiculo={operacionVehiculo}
        onSaved={cargar}
      />

      <UnidadDetalleDialog
        open={Boolean(detalleVehiculo)}
        onOpenChange={(open) => {
          if (!open) setDetalleVehiculo(null)
        }}
        vehiculo={detalleVehiculo}
        onSaved={cargar}
      />
    </div>
  )
}
