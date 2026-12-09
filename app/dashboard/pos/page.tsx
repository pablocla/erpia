"use client"

/**
 * Sistema POS — Punto de Venta
 *
 * Diseño full-screen optimizado para touch y teclado:
 *   - Panel izquierdo (60%): búsqueda + grilla de productos
 *   - Panel derecho (40%): carrito + totales + cobro
 *
 * Modos de operación:
 *   mostrador → venta directa al mostrador (default)
 *   mesa      → integrado con hospitald / Mesas y Comandas
 *   kiosko    → pantalla sin sidebar, botones XXL
 *
 * Atajos de teclado:
 *   /  o  F1      → foco en búsqueda
 *   F2            → cobro en efectivo
 *   F3            → cobro QR / MercadoPago
 *   F4            → toggle descuento global 10%
 *   F12 / Enter   → abrir cobro (con carrito lleno)
 *   Esc           → limpiar búsqueda / vaciar carrito
 *   + / -         → modificar cantidad del último ítem
 *   Del           → eliminar último ítem del carrito
 */

import {
  useState, useEffect, useCallback, useRef, useMemo,
  type KeyboardEvent,
} from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { SupervisorPinDialog } from "@/components/pos/supervisor-pin-dialog"
import { useToast } from "@/hooks/use-toast"
import {
  Search, ShoppingCart, Trash2, Plus, Minus, CreditCard,
  Banknote, Smartphone, Receipt, UtensilsCrossed, Store,
  Monitor, CheckCircle2, RefreshCw, X, ScanLine, Percent,
  ArrowLeft, Wallet, User, AlertTriangle, Printer, Settings,
  BarChart3, Lock, Unlock, BookOpen, ChevronDown, ChevronUp, Ticket, Package, Scale,
  WifiOff, CloudUpload, Wifi,
} from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import dynamic from "next/dynamic"
import { PosPendientesPanel } from "@/components/pos/pos-pendientes-panel"
import { PosPluBar } from "@/components/pos/pos-plu-bar"
import { PosAlertStrip, type PosAlertItem } from "@/components/pos/pos-alert-strip"
import {
  vibrarAgregarProducto, ordenarClientesPos, labelCajaBadge, mensajeCajaBloqueada,
  type CajaMotivo,
} from "@/lib/pos/pos-feedback"
import { parseApiList } from "@/lib/api/parse-list-response"
import { usePosLayout } from "@/hooks/use-pos-layout"
import { useAlmacenRosario } from "@/hooks/use-almacen-rosario"
import type { PosAfipStatus } from "@/lib/pos/pos-afip-status"
import { tipoFacturaSugerido } from "@/lib/pos/pos-tipo-factura"
import {
  guardarVentaSuspendida,
  type VentaSuspendida,
} from "@/lib/pos/ventas-suspendidas"
import type { FiscalEmissionData } from "@/components/fiscal/fiscal-emission-result"
import { PosSkuGateButton } from "@/components/pos/pos-sku-gate-button"

const PactarImplementacionArca = dynamic(
  () => import("@/components/comercial/pactar-implementacion-arca").then((m) => m.PactarImplementacionArca),
  { ssr: false },
)
const PosPendientesDrawer = dynamic(
  () => import("@/components/pos/pos-pendientes-drawer").then((m) => m.PosPendientesDrawer),
  { ssr: false },
)
const PosVentasHoyDrawer = dynamic(
  () => import("@/components/pos/pos-ventas-hoy-drawer").then((m) => m.PosVentasHoyDrawer),
  { ssr: false },
)
const PosCartSheet = dynamic(
  () => import("@/components/pos/pos-cart-sheet").then((m) => m.PosCartSheet),
  { ssr: false },
)
const FiscalEmissionResult = dynamic(
  () => import("@/components/fiscal/fiscal-emission-result").then((m) => m.FiscalEmissionResult),
  { ssr: false },
)
const FiscalTicketView = dynamic(
  () => import("@/components/fiscal/fiscal-ticket-view").then((m) => m.FiscalTicketView),
  { ssr: false },
)
const FiscalOutputActions = dynamic(
  () => import("@/components/fiscal/fiscal-output-actions").then((m) => m.FiscalOutputActions),
  { ssr: false },
)
const BalanzaNumpad = dynamic(
  () => import("@/components/pos/balanza-numpad").then((m) => m.BalanzaNumpad),
  { ssr: false },
)
const PosBarcodeCamera = dynamic(
  () => import("@/components/pos/pos-barcode-camera").then((m) => m.PosBarcodeCamera),
  { ssr: false },
)
const PosTicketTermico = dynamic(
  () => import("@/components/pos/ticket-termico").then((m) => m.PosTicketTermico),
  { ssr: false },
)
const PosVariantePicker = dynamic(
  () => import("@/components/pos/pos-variante-picker").then((m) => m.PosVariantePicker),
  { ssr: false },
)
const PosEnvasesDialog = dynamic(
  () => import("@/components/pos/pos-envases-dialog").then((m) => m.PosEnvasesDialog),
  { ssr: false },
)
import type { TicketLegalData } from "@/lib/fiscal/ticket-legal"
import type { SalidaComprobante } from "@/lib/fiscal/emission-config"
import { resolvePosComprobante } from "@/lib/fiscal/pos-comprobante-policy"
import type { VarianteGrupo } from "@/lib/pos/pos-catalogo-grupos"
import { beepEscaneoError, beepEscaneoOk } from "@/lib/pos/barcode-feedback"
import { productoRequiereCantidadVariable } from "@/lib/pos/producto-cantidad-variable"
import { parseEAN13ScaleBarcode } from "@/lib/pos/ean13-scale-parser"
import { useAuthStore } from "@/lib/stores"
import { useTranslations } from "next-intl"
import { useOfflineManager } from "@/hooks/use-offline-manager"

const POS_DRAFT_KEY = "erp:pos:draft:v1"

// ──────────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────────

type ModoPos = "mostrador" | "mesa" | "kiosko"
type TipoFactura = "A" | "B" | "C" | "ticket"

interface Producto {
  id: number
  nombre: string
  codigo: string
  codigoBarras?: string
  precioVenta: number
  porcentajeIva: number
  stock: number
  unidad?: string
  categoria?: { id: number; nombre: string }
  esPlato?: boolean
  imagenUrl?: string
}

interface Categoria {
  id: number
  nombre: string
}

interface ItemCarrito {
  productoId: number
  descripcion: string
  precio: number
  cantidad: number
  porcentajeIva: number
  descuento: number
}

interface Pago {
  medio: string
  monto: number
  numeroVale?: string
}

interface Mesa {
  id: number
  numero: number
  estado: string
  comandas: { id: number; lineas: { nombre: string; cantidad: number; precio: number }[] }[]
}

interface Cliente {
  id: number
  nombre: string
  condicionIva?: string
  cuit?: string
  esGranEmpresa?: boolean
  fiadoHabilitado?: boolean
  limiteCredito?: number
  saldoCuentaCorriente?: number
}

const MEDIOS_PAGO = [
  { key: "efectivo", label: "Efectivo", icon: Banknote, color: "bg-green-500 hover:bg-green-600" },
  { key: "tarjeta_debito", label: "Débito", icon: CreditCard, color: "bg-blue-500 hover:bg-blue-600" },
  { key: "tarjeta_credito", label: "Crédito", icon: CreditCard, color: "bg-purple-500 hover:bg-purple-600" },
  { key: "qr", label: "QR/MP", icon: Smartphone, color: "bg-sky-500 hover:bg-sky-600" },
  { key: "transferencia", label: "Transfer.", icon: Receipt, color: "bg-orange-500 hover:bg-orange-600" },
  { key: "cuenta_corriente", label: "Cta. Cte.", icon: Wallet, color: "bg-gray-500 hover:bg-gray-600" },
  { key: "vale", label: "Vale", icon: Ticket, color: "bg-amber-500 hover:bg-amber-600" },
]

const NUMPAD_KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0", "⌫"]

// ──────────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────────

export default function POSPage() {
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const { promos: promosHoy, refreshPromos } = useAlmacenRosario()
  const searchRef = useRef<HTMLInputElement>(null)
  const montoEfectivoRef = useRef<HTMLInputElement>(null)

  // ── Estado general ──────────────────────────────────────────
  const [modo, setModo] = useState<ModoPos>("mostrador")
  const { layout: posLayout } = usePosLayout(modo)

  useEffect(() => {
    const mode = searchParams.get("mode")
    if (mode === "kiosk" || mode === "kiosko") {
      setModo("kiosko")
    }
  }, [searchParams])
  const [cajaId, setCajaId] = useState<number | null>(null)
  /** Multi-caja (p. ej. Velde: Corriente / Ahorro). Vacío o 1 → comportamiento histórico. */
  const [cajasAbiertas, setCajasAbiertas] = useState<Array<{ id: number; nombre: string }>>([])
  const [cajaTiposPos, setCajaTiposPos] = useState<Array<{ id: number; nombre: string }>>([])
  const [abrirCajaTipoId, setAbrirCajaTipoId] = useState("")
  const [cajaOk, setCajaOk] = useState<boolean | null>(null)
  const [cajaMotivo, setCajaMotivo] = useState<CajaMotivo | null>(null)
  const [fiadoActivo, setFiadoActivo] = useState(false)
  const [envasesActivo, setEnvasesActivo] = useState(false)
  const [valesActivo, setValesActivo] = useState(false)
  const {
    isOnline,
    offlineCount: ventasOfflineCount,
    isSyncing: sincronizando,
    addToQueue: addOfflineSale,
    syncQueue: sincronizarOffline,
  } = useOfflineManager()
  const [envasesDialogOpen, setEnvasesDialogOpen] = useState(false)
  const [valeInfo, setValeInfo] = useState<Record<number, { saldo: number; numero: string }>>({})
  const [afipStatus, setAfipStatus] = useState<PosAfipStatus | null>(null)
  const [ventasHoy, setVentasHoy] = useState(0)
  const [imprimiendoFiscal, setImprimiendoFiscal] = useState(false)

  // ── Productos ───────────────────────────────────────────────
  const [productos, setProductos] = useState<Producto[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [categoriaActiva, setCategoriaActiva] = useState<number | "all">("all")
  const [busqueda, setBusqueda] = useState("")
  const [cargandoProductos, setCargandoProductos] = useState(false)
  const [mostrarAccesosRapidos, setMostrarAccesosRapidos] = useState<boolean>(() => {
    if (typeof window === "undefined") return false
    const saved = localStorage.getItem("pos_show_plu_bar")
    return saved === "true"
  })

  const categoriasVisibles = useMemo(() => {
    const idsConProductos = new Set(
      productos.map((p) => p.categoria?.id).filter((id): id is number => typeof id === "number"),
    )
    return categorias.filter((c) => idsConProductos.has(c.id))
  }, [categorias, productos])

  // ── Carrito ─────────────────────────────────────────────────
  const [carrito, setCarrito] = useState<ItemCarrito[]>([])
  const [descuentoGlobal, setDescuentoGlobal] = useState(0)
  // G-03: PIN de supervisor cuando el descuento supera el tope del rol (el servidor decide)
  const autorizacionSupervisorRef = useRef<{ pin: string; motivo: string } | null>(null)
  const [supervisorDialog, setSupervisorDialog] = useState<{
    open: boolean
    error?: string
    descuentoPct?: number
    maxPct?: number
  }>({ open: false })

  // ── Cliente / Mesa ──────────────────────────────────────────
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [clienteId, setClienteId] = useState<number | null>(null)
  const [mesas, setMesas] = useState<Mesa[]>([])
  const [mesaId, setMesaId] = useState<number | null>(null)
  const [tipoFactura, setTipoFactura] = useState<TipoFactura>("ticket")

  // ── Cobro ───────────────────────────────────────────────────
  const [modalCobroOpen, setModalCobroOpen] = useState(false)
  const [pagos, setPagos] = useState<Pago[]>([{ medio: "efectivo", monto: 0 }])
  const [numpadTarget, setNumpadTarget] = useState<number>(0) // índice del pago activo
  const [numpadInput, setNumpadInput] = useState("")
  const [procesando, setProcesando] = useState(false)
  const [ventaExitosa, setVentaExitosa] = useState<{
    facturaId?: number
    numeroCompleto: string
    total: number
    vuelto: number
    cae?: string
    vencimientoCAE?: string
    qrBase64?: string
    afipError?: string
    esFce?: boolean
    esExportacion?: boolean
    modalidadAuth?: "CAE" | "CAEA" | "NINGUNA"
    pendienteCae?: boolean
    esTicket?: boolean
    tipo?: string
    ivaDesglose?: { pct: string; neto: number; iva: number }[]
    lineas?: { descripcion: string; cantidad: number; precio: number }[]
    medioPago?: string
    empresaNombre?: string
  } | null>(null)
  const [ticketLegal, setTicketLegal] = useState<TicketLegalData | null>(null)
  const [salidaComprobante, setSalidaComprobante] = useState<SalidaComprobante>("preguntar")
  const [imprimirAuto, setImprimirAuto] = useState(false)
  const [modoComprobante, setModoComprobante] = useState<"afip" | "cajero" | "ticket_solo">("afip")
  const [tipoDefaultAfip, setTipoDefaultAfip] = useState<"auto" | "A" | "B" | "C">("auto")
  const [permitirTicketSinAfip, setPermitirTicketSinAfip] = useState(true)
  const [pactarArcaOpen, setPactarArcaOpen] = useState(false)
  const [tiposComprobantePermitidos, setTiposComprobantePermitidos] = useState<TipoFactura[]>([
    "A", "B", "C", "ticket",
  ])
  const [selectorTipoBloqueado, setSelectorTipoBloqueado] = useState(false)
  const [etiquetaModoFiscal, setEtiquetaModoFiscal] = useState("AFIP electrónico")
  const [propina, setPropina] = useState(0)
  const [catalogoGrupos, setCatalogoGrupos] = useState<{
    variantes: VarianteGrupo[]
    productoIdsConVariantes: number[]
    productoIdsCombo: number[]
  } | null>(null)
  const [grupoVariante, setGrupoVariante] = useState<VarianteGrupo | null>(null)
  const [variantePickerOpen, setVariantePickerOpen] = useState(false)
  const [indicesCobro, setIndicesCobro] = useState<number[] | null>(null)
  const [indicesSeleccionados, setIndicesSeleccionados] = useState<Set<number>>(new Set())
  const [mpQrDataUrl, setMpQrDataUrl] = useState<string | null>(null)
  const [mpQrRef, setMpQrRef] = useState<string | null>(null)
  const [mpQrLoading, setMpQrLoading] = useState(false)
  const [mpQrAprobado, setMpQrAprobado] = useState(false)
  const [umbralMipyme, setUmbralMipyme] = useState(5_468_127)
  const [tipoManual, setTipoManual] = useState(false)
  const [balanzaProducto, setBalanzaProducto] = useState<Producto | null>(null)
  const [balanzaOpen, setBalanzaOpen] = useState(false)
  const [modoBalanza, setModoBalanza] = useState<"price" | "weight">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("pos_scale_mode")
      if (saved === "weight" || saved === "price") return saved
    }
    return "price"
  })
  const authUser = useAuthStore((s) => s.user)
  const empresaNombre = authUser?.empresaNombre ?? "Comercio"

  // ── Modal mesas (modo mesa) ─────────────────────────────────
  const [modalMesasOpen, setModalMesasOpen] = useState(false)
  const [cartSheetOpen, setCartSheetOpen] = useState(false)
  const [numpadAbierto, setNumpadAbierto] = useState(false)
  const [abrirCajaSaldoInicial, setAbrirCajaSaldoInicial] = useState("0")
  const [abrirCajaTurno, setAbrirCajaTurno] = useState<"mañana" | "tarde" | "noche">("mañana")
  const [abrirCajaLoading, setAbrirCajaLoading] = useState(false)
  const [abrirCajaError, setAbrirCajaError] = useState("")

  // ── Error ───────────────────────────────────────────────────
  const [error, setError] = useState("")

  // ──────────────────────────────────────────────────────────────
  // Auth helper
  // ──────────────────────────────────────────────────────────────
  const authH = useCallback((): HeadersInit => {
    const t = typeof window !== "undefined" ? localStorage.getItem("token") : ""
    return t ? { Authorization: `Bearer ${t}` } : {}
  }, [])

  // ──────────────────────────────────────────────────────────────
  // Carga inicial
  // ──────────────────────────────────────────────────────────────
  const cargarConfigEmision = useCallback(async () => {
    try {
      const res = await fetch("/api/config/fiscal-emision", { headers: authH() })
      if (res.ok) {
        const cfg = await res.json()
        setSalidaComprobante(cfg.salida ?? "preguntar")
        setImprimirAuto(!!cfg.imprimirAuto)
        const modo = (cfg.modoComprobante ?? "afip") as "afip" | "cajero" | "ticket_solo"
        setModoComprobante(modo)
        setTipoDefaultAfip(cfg.tipoDefaultAfip ?? "auto")
        setPermitirTicketSinAfip(cfg.permitirTicketSinAfip !== false)
        if (modo === "ticket_solo") {
          setTipoFactura("ticket")
          setTipoManual(false)
        } else if (modo === "afip") {
          const def = cfg.tipoDefaultAfip === "A" || cfg.tipoDefaultAfip === "C"
            ? cfg.tipoDefaultAfip
            : "B"
          setTipoFactura(def)
          setTipoManual(false)
        }
      }
    } catch { /* silent */ }
  }, [authH])

  const cargarCatalogoGrupos = useCallback(async () => {
    try {
      const res = await fetch("/api/pos/catalogo-grupos", { headers: authH() })
      if (res.ok) setCatalogoGrupos(await res.json())
    } catch { /* silent */ }
  }, [authH])

  const cargarTicketLegal = useCallback(async (facturaId: number) => {
    try {
      const res = await fetch(`/api/fiscal/ticket-legal?facturaId=${facturaId}`, { headers: authH() })
      if (res.ok) {
        const raw = await res.json()
        setTicketLegal({
          ...raw,
          factura: { ...raw.factura, fecha: new Date(raw.factura.fecha), vencimientoCAE: new Date(raw.factura.vencimientoCAE) },
        })
      }
    } catch {
      setTicketLegal(null)
    }
  }, [authH])

  const abrirCajaInSitu = async () => {
    setAbrirCajaLoading(true)
    setAbrirCajaError("")
    try {
      const res = await fetch("/api/caja", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authH() },
        body: JSON.stringify({
          saldoInicial: parseFloat(abrirCajaSaldoInicial) || 0,
          turno: abrirCajaTurno,
          observaciones: "Apertura rápida desde POS",
          cajaTipoId: abrirCajaTipoId ? Number(abrirCajaTipoId) : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 402 || data.codigo === "CAP_SEGUNDA_CAJA") {
          setAbrirCajaError("Ya hay una caja abierta. La 2ª caja simultánea es extra.")
          return
        }
        setAbrirCajaError(data.error || "No se pudo abrir la caja")
        return
      }
      toast({ title: "Caja abierta", description: `Turno ${abrirCajaTurno} iniciado con éxito` })
      await verificarCaja()
    } catch {
      setAbrirCajaError("Error de conexión al abrir caja")
    } finally {
      setAbrirCajaLoading(false)
    }
  }

  const verificarCaja = useCallback(async () => {
    try {
      const res = await fetch("/api/pos/venta", { headers: authH() })
      if (res.status === 401) {
        setCajaOk(false)
        setCajaMotivo("auth")
        setCajaId(null)
        setAfipStatus(null)
        return
      }
      if (!res.ok) {
        setCajaOk(false)
        setCajaMotivo("red")
        setCajaId(null)
        setAfipStatus(null)
        return
      }
      const data = await res.json()
      setCajaOk(!!data.cajaAbierta)
      setCajaMotivo(data.cajaAbierta ? null : "cerrada")
      const abiertas: Array<{ id: number; nombre: string }> = Array.isArray(data.cajasAbiertas)
        ? data.cajasAbiertas
        : []
      setCajasAbiertas(abiertas)
      setCajaId((prev) =>
        prev != null && abiertas.some((c) => c.id === prev) ? prev : (data.cajaId ?? null),
      )
      setAfipStatus(data.afip ?? null)
      setVentasHoy(data.ventasHoy ?? 0)
      setFiadoActivo(!!data.fiadoActivo)
      setEnvasesActivo(!!data.envasesActivo)
      setValesActivo(!!data.valesActivo)
    } catch {
      setCajaOk(false)
      setCajaMotivo("red")
      setCajaId(null)
      setAfipStatus(null)
    }
  }, [authH])

  const cargarProductos = useCallback(async (q = "") => {
    setCargandoProductos(true)
    try {
      const params = new URLSearchParams({ soloActivos: "true" })
      if (q) params.set("search", q)
      if (categoriaActiva !== "all") params.set("categoriaId", String(categoriaActiva))
      const res = await fetch(`/api/productos?${params}`, { headers: authH() })
      const data = await res.json()
      setProductos(Array.isArray(data) ? data.slice(0, 80) : [])
    } catch {
      /* silent */
    } finally {
      setCargandoProductos(false)
    }
  }, [authH, categoriaActiva])

  const cargarCategorias = useCallback(async () => {
    try {
      const res = await fetch("/api/maestros/categorias", { headers: authH() })
      const data = await res.json()
      setCategorias(parseApiList(data))
    } catch { /* silent */ }
  }, [authH])

  const cargarClientes = useCallback(async () => {
    try {
      const res = await fetch("/api/clientes?take=500", { headers: authH() })
      const data = await res.json()
      setClientes(parseApiList(data))
    } catch { /* silent */ }
  }, [authH])

  const cargarMesas = useCallback(async () => {
    try {
      const res = await fetch("/api/hospitalidad", { headers: authH() })
      const data = await res.json()
      setMesas(data.mesas ?? [])
    } catch { /* silent */ }
  }, [authH])

  useEffect(() => {
    fetch("/api/caja/tipos", { headers: authH() })
      .then((r) => (r.ok ? r.json() : []))
      .then((tipos) => setCajaTiposPos(Array.isArray(tipos) ? tipos : []))
      .catch(() => setCajaTiposPos([]))
  }, [authH])

  useEffect(() => {
    verificarCaja()
    cargarConfigEmision()
    cargarCatalogoGrupos()
    cargarCategorias()
    cargarProductos()
    cargarClientes()
    if (modo === "mesa") cargarMesas()
    fetch("/api/config/parametros-fiscales", { headers: authH() })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          const p = data.find((x: { clave: string }) => x.clave === "umbral_mipyme")
          if (p) setUmbralMipyme(Number(p.valor))
        }
      })
      .catch(() => { /* silencioso */ })
    const draftKey = authUser?.empresaId ? `erp:pos:draft:${authUser.empresaId}:${authUser.id}` : null
    try {
      if (draftKey) {
        const raw = localStorage.getItem(draftKey)
        if (raw) {
          const draft = JSON.parse(raw) as {
            items: ItemCarrito[]
            clienteId: number | null
            mesaId: number | null
            descuentoGlobal: number
            tipoFactura: TipoFactura
          }
          if (draft.items?.length) {
            setCarrito(draft.items)
            setClienteId(draft.clienteId)
            setMesaId(draft.mesaId)
            setDescuentoGlobal(draft.descuentoGlobal ?? 0)
            if (draft.tipoFactura) setTipoFactura(draft.tipoFactura)
          }
        }
      }
    } catch { /* silencioso */ }
  }, [verificarCaja, cargarCategorias, cargarProductos, cargarClientes, cargarMesas, modo, authH, authUser?.empresaId, authUser?.id])

  useEffect(() => {
    if (clienteId && !tipoManual) {
      const c = clientes.find((x) => x.id === clienteId)
      if (c?.condicionIva) setTipoFactura(tipoFacturaSugerido(c.condicionIva))
    }
  }, [clienteId, clientes, tipoManual])

  const currentDraftKey = authUser?.empresaId ? `erp:pos:draft:${authUser.empresaId}:${authUser.id}` : null

  useEffect(() => {
    if (!currentDraftKey) return
    if (carrito.length === 0) {
      localStorage.removeItem(currentDraftKey)
      return
    }
    localStorage.setItem(
      currentDraftKey,
      JSON.stringify({
        items: carrito,
        clienteId,
        mesaId,
        descuentoGlobal,
        tipoFactura,
      }),
    )
  }, [currentDraftKey, carrito, clienteId, mesaId, descuentoGlobal, tipoFactura])

  useEffect(() => { cargarProductos(busqueda) }, [busqueda, categoriaActiva, cargarProductos])

  // ──────────────────────────────────────────────────────────────
  // Carrito helpers
  // ──────────────────────────────────────────────────────────────
  const agregarProducto = (
    p: Producto,
    opts?: {
      precio?: number
      descuento?: number
      cantidad?: number
      descripcion?: string
      noMerge?: boolean
    },
  ) => {
    if (posLayout.ux.hapticOnAdd) vibrarAgregarProducto()
    beepEscaneoOk()
    const precio = opts?.precio ?? p.precioVenta
    const descuento = opts?.descuento ?? 0
    const cantidad = opts?.cantidad ?? 1
    const descripcion = opts?.descripcion ?? p.nombre
    setCarrito((prev) => {
      if (!opts?.noMerge && cantidad === 1 && !opts?.descripcion) {
        const existing = prev.findIndex((i) => i.productoId === p.id)
        if (existing >= 0) {
          return prev.map((item, idx) =>
            idx === existing
              ? {
                  ...item,
                  cantidad: item.cantidad + 1,
                  precio: opts?.precio != null ? precio : item.precio,
                  descuento: opts?.descuento != null ? descuento : item.descuento,
                }
              : item,
          )
        }
      }
      return [
        ...prev,
        {
          productoId: p.id,
          descripcion,
          precio,
          cantidad,
          porcentajeIva: p.porcentajeIva ?? 21,
          descuento,
        },
      ]
    })
  }

  const evaluarYAgregar = useCallback(
    async (p: Producto) => {
      try {
        const res = await fetch("/api/pos/almacen/evaluar-producto", {
          method: "POST",
          headers: { ...authH(), "Content-Type": "application/json" },
          body: JSON.stringify({ productoId: p.id, precioLista: p.precioVenta }),
        })
        if (res.ok) {
          const ev = await res.json()
          if (ev.bloquear) {
            toast({
              variant: "destructive",
              title: "Margen negativo",
              description: ev.alertas?.[0]?.mensaje ?? "Actualizá el precio en góndola",
            })
            return
          }
          for (const a of ev.alertas ?? []) {
            if (a.severidad === "warning") {
              toast({ title: a.mensaje, variant: "default" })
            }
          }
          agregarProducto(p, {
            precio: ev.precioFinal ?? p.precioVenta,
            descuento: ev.descuentoPct ?? 0,
          })
          return
        }
      } catch {
        /* fallback directo */
      }
      agregarProducto(p)
    },
    [authH, toast],
  )

  const iniciarAgregarProducto = useCallback(
    (p: Producto) => {
      if (productoRequiereCantidadVariable(p.unidad)) {
        setBalanzaProducto(p)
        setBalanzaOpen(true)
        return
      }
      void evaluarYAgregar(p)
    },
    [evaluarYAgregar],
  )

  const clicProducto = (p: Producto) => {
    const grupo = catalogoGrupos?.variantes.find((g) =>
      g.variantes.some((v) => v.id === p.id),
    )
    if (grupo && grupo.variantes.length > 1) {
      setGrupoVariante(grupo)
      setVariantePickerOpen(true)
      return
    }
    iniciarAgregarProducto(p)
  }

  const buscarYAgregarCodigo = useCallback((code: string) => {
    const scale = parseEAN13ScaleBarcode(code, 100, modoBalanza)
    const lookupCode = scale.isScaleBarcode && scale.productSku
      ? scale.productSku.replace(/^0+/, "") || scale.productSku
      : code
    const skuCandidates = scale.isScaleBarcode && scale.productSku
      ? [scale.productSku, scale.productSku.replace(/^0+/, ""), lookupCode, code]
      : [code]

    const matchLocal = productos.find(
      (prod) =>
        skuCandidates.some(
          (c) => prod.codigoBarras === c || prod.codigo === c || prod.codigo === code,
        ),
    )

    const finishAdd = (p: Producto) => {
      if (scale.isScaleBarcode) {
        if (scale.mode === "weight" && scale.weightKg != null && scale.weightKg > 0) {
          const qty = Math.round(scale.weightKg * 1000) / 1000
          agregarProducto(p, {
            precio: p.precioVenta,
            cantidad: qty > 0 ? qty : 1,
          })
          beepEscaneoOk()
          toast({
            title: "Balanza (Peso)",
            description: `${p.nombre} · ${qty} kg ($${(qty * p.precioVenta).toFixed(2)})`,
            duration: 1500,
          })
          return
        }
        if (scale.totalPrice != null && scale.totalPrice > 0 && p.precioVenta > 0) {
          const qty = Math.round((scale.totalPrice / p.precioVenta) * 1000) / 1000
          agregarProducto(p, {
            precio: p.precioVenta,
            cantidad: qty > 0 ? qty : 1,
          })
          beepEscaneoOk()
          toast({
            title: "Balanza (Importe)",
            description: `${p.nombre} · $${scale.totalPrice.toFixed(2)} (${qty} kg)`,
            duration: 1500,
          })
          return
        }
      }
      iniciarAgregarProducto(p)
      beepEscaneoOk()
      toast({ title: "Agregado", description: p.nombre, duration: 1200 })
    }

    if (matchLocal) {
      finishAdd(matchLocal)
      return
    }

    fetch(`/api/productos?codigoBarras=${encodeURIComponent(lookupCode)}&soloActivos=true`, {
      headers: authH(),
    })
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : []
        const found = list.find(
          (prod: Producto) =>
            skuCandidates.some(
              (c) => prod.codigoBarras === c || prod.codigo === c,
            ) ||
            prod.codigoBarras === code ||
            prod.codigo === code,
        )
        if (found) {
          finishAdd(found)
        } else {
          beepEscaneoError()
          toast({
            variant: "destructive",
            title: "No encontrado",
            description: scale.isScaleBarcode
              ? `PLU balanza ${scale.productSku}`
              : `Código ${code}`,
          })
        }
      })
      .catch(() => {
        beepEscaneoError()
        toast({ variant: "destructive", title: "Error al buscar código" })
      })
  }, [productos, authH, toast, iniciarAgregarProducto, agregarProducto, modoBalanza])

  const seleccionarVariante = (productoId: number) => {
    const p = productos.find((x) => x.id === productoId)
    if (p) iniciarAgregarProducto(p)
    else {
      fetch(`/api/productos?search=&soloActivos=true`, { headers: authH() })
        .then((r) => r.json())
        .then((data) => {
          const found = (Array.isArray(data) ? data : []).find(
            (x: Producto) => x.id === productoId,
          )
          if (found) iniciarAgregarProducto(found)
        })
    }
  }

  const cambiarCantidad = (idx: number, delta: number) => {
    setCarrito((prev) =>
      prev
        .map((item, i) => i === idx ? { ...item, cantidad: Math.max(0, item.cantidad + delta) } : item)
        .filter((item) => item.cantidad > 0)
    )
  }

  const eliminarItem = (idx: number) => {
    setCarrito((prev) => prev.filter((_, i) => i !== idx))
  }

  const vaciarCarrito = () => {
    setCarrito([])
    setMesaId(null)
    setClienteId(null)
    setDescuentoGlobal(0)
    setError("")
    setBusqueda("")
    searchRef.current?.focus()
  }

  const suspenderVenta = () => {
    if (carrito.length === 0) return
    guardarVentaSuspendida({
      items: carrito.map((i) => ({
        productoId: i.productoId,
        descripcion: i.descripcion,
        precio: i.precio,
        cantidad: i.cantidad,
        porcentajeIva: i.porcentajeIva,
        descuento: i.descuento,
      })),
      total,
      clienteId,
      mesaId,
      descuentoGlobal,
      tipoFactura,
    })
    vaciarCarrito()
    toast({ title: "Venta suspendida", description: "Podés recuperarla desde Pendientes del turno" })
  }

  const recuperarVenta = (venta: VentaSuspendida) => {
    setCarrito(
      venta.items.map((i) => ({
        productoId: i.productoId,
        descripcion: i.descripcion,
        precio: i.precio,
        cantidad: i.cantidad,
        porcentajeIva: i.porcentajeIva,
        descuento: i.descuento,
      }))
    )
    setClienteId(venta.clienteId ?? null)
    setMesaId(venta.mesaId ?? null)
    setDescuentoGlobal(venta.descuentoGlobal ?? 0)
    if (venta.tipoFactura) setTipoFactura(venta.tipoFactura as TipoFactura)
    toast({ title: "Venta recuperada", description: `${venta.items.length} ítem(s) cargados` })
  }

  // ──────────────────────────────────────────────────────────────
  // Totales (Precision Decimal Fix)
  // ──────────────────────────────────────────────────────────────
  const carritoActivo = useMemo(() => {
    if (!indicesCobro?.length) return carrito
    return indicesCobro.map((i) => carrito[i]).filter(Boolean)
  }, [carrito, indicesCobro])

  const calcTotales = (items = carritoActivo) => {
    let subtotalCents = 0
    let totalIvaCents = 0
    for (const item of items) {
      const base = item.precio * item.cantidad * (1 - (item.descuento + descuentoGlobal) / 100)
      const neto = base / (1 + item.porcentajeIva / 100)
      subtotalCents += Math.round(neto * 100)
      totalIvaCents += Math.round((base - neto) * 100)
    }
    const propinaCents = Math.round(propina * 100)
    const totalCents = subtotalCents + totalIvaCents + propinaCents
    return {
      subtotal: subtotalCents / 100,
      iva: totalIvaCents / 100,
      propina,
      total: totalCents / 100,
    }
  }

  const { subtotal, iva, total } = calcTotales()
  const totalSinPropina = subtotal + iva

  const productosVisibles = useMemo(() => {
    if (!catalogoGrupos?.variantes.length) return productos
    const idsVariantes = new Set(catalogoGrupos.productoIdsConVariantes)
    return productos.filter((p) => {
      if (!idsVariantes.has(p.id)) return true
      const grupo = catalogoGrupos.variantes.find((g) =>
        g.variantes.some((v) => v.id === p.id),
      )
      return grupo?.variantes[0]?.id === p.id
    })
  }, [productos, catalogoGrupos])

  // ──────────────────────────────────────────────────────────────
  // Cobro / Numpad
  // ──────────────────────────────────────────────────────────────
  const abrirCobro = (opts?: { medio?: string; monto?: number; indices?: number[] }) => {
    const items = opts?.indices?.length
      ? opts.indices.map((i) => carrito[i]).filter(Boolean)
      : carrito
    if (items.length === 0) return
    setIndicesCobro(opts?.indices?.length ? opts.indices : null)
    const montoCobro = calcTotales(items).total
    const medio = opts?.medio ?? "efectivo"
    const monto = opts?.monto ?? montoCobro
    setPagos([{ medio, monto }])
    setNumpadTarget(0)
    setNumpadInput(String(monto))
    setVentaExitosa(null)
    setError("")
    setMpQrDataUrl(null)
    setMpQrRef(null)
    setMpQrAprobado(false)
    setNumpadAbierto(medio === "efectivo" && posLayout.cobro.numpadDefaultOpen)
    setModalCobroOpen(true)
    void refreshPromos()
    setTimeout(() => montoEfectivoRef.current?.select(), 100)
  }

  const generarQrMercadoPago = async () => {
    setMpQrLoading(true)
    setMpQrAprobado(false)
    try {
      const res = await fetch("/api/pos/mercadopago-qr", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authH() },
        body: JSON.stringify({ monto: total, descripcion: "Venta POS" }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? "No se pudo generar QR")
        return
      }
      setMpQrDataUrl(data.qrDataUrl)
      setMpQrRef(data.externalReference)
      toast({ title: "QR generado", description: "Mostrá el código al cliente" })
    } catch {
      setError("Error al generar QR MercadoPago")
    } finally {
      setMpQrLoading(false)
    }
  }

  useEffect(() => {
    if (!posLayout.ux.keyboardShortcuts) return

    let barcodeBuffer = ""
    let barcodeTimeout: NodeJS.Timeout | null = null
    let lastKeyTime = Date.now()

    const handler = (e: globalThis.KeyboardEvent) => {
      if (modalCobroOpen) return

      const now = Date.now()
      const diff = now - lastKeyTime
      lastKeyTime = now

      if (e.key !== "Enter" && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (barcodeBuffer.length > 0 && diff > 50) {
          barcodeBuffer = ""
        }
        barcodeBuffer += e.key
        if (barcodeTimeout) clearTimeout(barcodeTimeout)
        barcodeTimeout = setTimeout(() => { barcodeBuffer = "" }, 100)
      }
      if (e.key === "Enter") {
        if (barcodeBuffer.length >= 4) {
          e.preventDefault()
          const scannedCode = barcodeBuffer
          barcodeBuffer = ""
          buscarYAgregarCodigo(scannedCode)
          return
        }
        barcodeBuffer = ""
      }

      if (e.key === "/" || e.key === "F1") {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
      // F2: cobro efectivo · F3: cobro QR/MP · F4: foco descuento · F12: cobro genérico
      if (e.key === "F2" && carrito.length > 0) {
        e.preventDefault()
        abrirCobro()
        setPagos([{ medio: "efectivo", monto: 0 }])
      }
      if (e.key === "F3" && carrito.length > 0) {
        e.preventDefault()
        abrirCobro()
        setPagos([{ medio: "qr", monto: 0 }])
      }
      if (e.key === "F4") {
        e.preventDefault()
        setDescuentoGlobal((d) => (d === 0 ? 10 : d === 10 ? 0 : d))
      }
      if (e.key === "F12" && carrito.length > 0) {
        e.preventDefault()
        abrirCobro()
      }
      if (e.key === "Escape") {
        if (modalCobroOpen) return
        setBusqueda("")
        searchRef.current?.blur()
        if (carrito.length > 0 && !busqueda) {
          setCarrito([])
        }
      }
      if (e.key === "Delete" && carrito.length > 0) {
        setCarrito((c) => c.slice(0, -1))
      }
      if (e.key === "+" && carrito.length > 0) {
        setCarrito((c) => c.map((item, i) => i === c.length - 1 ? { ...item, cantidad: item.cantidad + 1 } : item))
      }
      if (e.key === "-" && carrito.length > 0) {
        setCarrito((c) => c.map((item, i) =>
          i === c.length - 1 && item.cantidad > 1 ? { ...item, cantidad: item.cantidad - 1 } : item
        ))
      }
    }

    const refocusHandler = () => {
      if (modalCobroOpen || envasesDialogOpen) return
      setTimeout(() => {
        const active = document.activeElement
        if (!active || active.tagName === "BODY" || (active.tagName !== "INPUT" && active.tagName !== "TEXTAREA" && active.getAttribute("role") !== "combobox")) {
          searchRef.current?.focus()
        }
      }, 150)
    }

    window.addEventListener("keydown", handler)
    window.addEventListener("click", refocusHandler)
    window.addEventListener("focus", refocusHandler)

    return () => {
      window.removeEventListener("keydown", handler)
      window.removeEventListener("click", refocusHandler)
      window.removeEventListener("focus", refocusHandler)
    }
  }, [carrito, busqueda, modalCobroOpen, envasesDialogOpen, posLayout.ux.keyboardShortcuts, buscarYAgregarCodigo, abrirCobro])

  useEffect(() => {
    let holdTimer: ReturnType<typeof setTimeout> | null = null
    const dispararPanico = async () => {
      try {
        const pos = await new Promise<GeolocationPosition | null>((resolve) => {
          if (!navigator.geolocation) return resolve(null)
          navigator.geolocation.getCurrentPosition(
            (p) => resolve(p),
            () => resolve(null),
            { timeout: 2500 },
          )
        })
        const res = await fetch("/api/pos/almacen/panico", {
          method: "POST",
          headers: { ...authH(), "Content-Type": "application/json" },
          body: JSON.stringify({
            lat: pos?.coords.latitude,
            lng: pos?.coords.longitude,
          }),
        })
        if (res.ok) {
          toast({ title: "Alerta silenciosa enviada" })
        }
      } catch {
        /* silencioso */
      }
    }
    const onDown = (e: KeyboardEvent | any) => {
      if (e.altKey && e.key === "F12") {
        holdTimer = setTimeout(() => void dispararPanico(), 3000)
        return
      }

      // Evitar interrumpir campos de entrada de texto excepto atajos con F-keys o Esc
      const isInput = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement

      if (e.key === "F1") {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === "F2") {
        e.preventDefault()
        if (carrito.length > 0) abrirCobro({ medio: "efectivo", monto: total })
      } else if (e.key === "F3") {
        e.preventDefault()
        if (carrito.length > 0) abrirCobro({ medio: "qr", monto: total })
      } else if (e.key === "F4") {
        e.preventDefault()
        setDescuentoGlobal((prev) => (prev === 10 ? 0 : 10))
        toast({ title: "Descuento 10%", description: descuentoGlobal === 10 ? "Descuento quitado" : "Descuento 10% aplicado" })
      } else if (e.key === "Escape") {
        if (busqueda) {
          setBusqueda("")
        } else if (modalCobroOpen) {
          setModalCobroOpen(false)
        }
      }
    }
    const onUp = (e: any) => {
      if (e.key === "F12" && holdTimer) {
        clearTimeout(holdTimer)
        holdTimer = null
      }
    }
    window.addEventListener("keydown", onDown)
    window.addEventListener("keyup", onUp)
    return () => {
      if (holdTimer) clearTimeout(holdTimer)
      window.removeEventListener("keydown", onDown)
      window.removeEventListener("keyup", onUp)
    }
  }, [authH, toast, carrito, total, busqueda, modalCobroOpen, descuentoGlobal])

  const abrirCobroFiado = () => {
    if (carrito.length === 0) return
    if (!fiadoActivo) {
      toast({
        variant: "destructive",
        title: "Libreta Fiado",
        description: "Activá Libreta Fiado en App Store → Almacén de Barrio",
      })
      return
    }
    if (!clienteId) {
      toast({ variant: "destructive", title: "Fiado", description: "Elegí el cliente del barrio en el carrito" })
      setCartSheetOpen(true)
      return
    }
    const c = clientes.find((x) => x.id === clienteId)
    if (!c?.fiadoHabilitado) {
      toast({
        variant: "destructive",
        title: "Cliente sin fiado",
        description: "Activá fiado en Clientes o dalo de alta en Libreta Fiado",
      })
      setCartSheetOpen(true)
      return
    }
    if (creditoDispPos != null && creditoDispPos < total) {
      toast({
        variant: "destructive",
        title: "Límite excedido",
        description: `Disponible: $${creditoDispPos.toLocaleString("es-AR")}`,
      })
      return
    }
    setTipoFactura("ticket")
    abrirCobro({ medio: "cuenta_corriente", monto: total })
  }

  const numpadPress = (key: string) => {
    setNumpadInput((prev) => {
      let next: string
      if (key === "⌫") next = prev.slice(0, -1) || "0"
      else if (key === "." && prev.includes(".")) next = prev
      else if (prev === "0" && key !== ".") next = key
      else next = prev + key
      const val = parseFloat(next) || 0
      setPagos((ps) => ps.map((p, i) => i === numpadTarget ? { ...p, monto: val } : p))
      return next
    })
  }

  const agregarMedioPago = () => {
    const montoPendiente = Math.max(0, total - pagos.reduce((s, p) => s + p.monto, 0))
    setPagos((ps) => [...ps, { medio: "tarjeta_debito", monto: montoPendiente }])
    setNumpadTarget(pagos.length)
    setNumpadInput(String(montoPendiente))
  }

  const eliminarPago = (idx: number) => {
    if (pagos.length <= 1) return
    setPagos((ps) => ps.filter((_, i) => i !== idx))
    setNumpadTarget(0)
    setNumpadInput(String(pagos[0].monto))
  }

  const totalPagado = pagos.reduce((s, p) => s + p.monto, 0)
  const vuelto = Math.max(0, totalPagado - total)
  const faltaPagar = Math.max(0, total - totalPagado)

  const validarVale = async (idx: number, numero: string) => {
    if (!numero.trim()) {
      setValeInfo((v) => {
        const next = { ...v }
        delete next[idx]
        return next
      })
      return
    }
    try {
      const res = await fetch("/api/vales/validar", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authH() },
        body: JSON.stringify({ numero: numero.trim() }),
      })
      const data = await res.json()
      if (!res.ok) {
        setValeInfo((v) => {
          const next = { ...v }
          delete next[idx]
          return next
        })
        toast({ variant: "destructive", title: "Vale", description: data.error })
        return
      }
      setValeInfo((v) => ({
        ...v,
        [idx]: { saldo: data.saldoRestante, numero: data.numero },
      }))
      setPagos((ps) =>
        ps.map((p, i) =>
          i === idx ? { ...p, monto: Math.min(p.monto || data.saldoRestante, data.saldoRestante) } : p,
        ),
      )
    } catch {
      toast({ variant: "destructive", title: "Vale", description: "Error al validar" })
    }
  }

  // ──────────────────────────────────────────────────────────────
  // Ejecutar venta
  // ──────────────────────────────────────────────────────────────
  const ejecutarVenta = async () => {
    if (faltaPagar > 0.01) {
      setError(`Falta cubrir $${faltaPagar.toFixed(2)} del total`)
      return
    }
    if (!cajaId) {
      setError(mensajeCajaBloqueada(cajaMotivo))
      return
    }
    if (afipBloqueaFiscal) {
      setError("Configurá el certificado AFIP o usá Ticket (sin CAE)")
      return
    }

    setProcesando(true)
    setError("")

    try {
      const autorizacionSupervisor = autorizacionSupervisorRef.current
      autorizacionSupervisorRef.current = null
      const itemsVenta = carritoActivo
      if (!itemsVenta || itemsVenta.length === 0) {
        setError("El carrito está vacío. Agregá al menos un producto antes de cobrar.")
        setProcesando(false)
        return
      }

      const pagosValidos = pagos
        .filter((p) => Number(p.monto) > 0)
        .map((p) => ({
          medio: p.medio,
          monto: Number(p.monto),
          numeroVale: p.numeroVale || undefined,
        }))

      if (pagosValidos.length === 0) {
        setError("Ingresá al menos un medio de pago con un monto válido.")
        setProcesando(false)
        return
      }

      const body = {
        clienteId: clienteId ? Number(clienteId) : undefined,
        mesaId: indicesCobro ? undefined : (mesaId ? Number(mesaId) : undefined),
        // Solo con 2+ cajas abiertas: sin esto la API usa la única abierta (comportamiento histórico)
        ...(cajasAbiertas.length > 1 && cajaId ? { cajaId } : {}),
        tipoFactura,
        lineas: itemsVenta.map((i) => ({
          productoId: i.productoId ? Number(i.productoId) : undefined,
          descripcion: i.descripcion || "Producto",
          cantidad: Number(i.cantidad || 1),
          precioUnitario: Number(i.precio || 0),
          porcentajeIva: Number(i.porcentajeIva ?? 21),
          descuento: Number(i.descuento ?? 0),
        })),
        pagos: pagosValidos,
        descuentoGlobal: Number(descuentoGlobal ?? 0),
        propina: indicesCobro ? 0 : Number(propina ?? 0),
        ...(autorizacionSupervisor ? { autorizacionSupervisor } : {}),
      }

      let res
      let data: any
      let isOfflineMode = !navigator.onLine

      if (!isOfflineMode) {
        try {
          res = await fetch("/api/pos/venta", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authH() },
            body: JSON.stringify(body),
          })
          data = await res.json()
          if (
            res.status === 403 &&
            [
              "DESCUENTO_REQUIERE_SUPERVISOR",
              "PIN_SUPERVISOR_INVALIDO",
              "SUPERVISOR_SIN_TOPE_SUFICIENTE",
              "AUTORIZACION_PROPIA",
            ].includes(data.codigo)
          ) {
            setSupervisorDialog({
              open: true,
              error: data.codigo === "DESCUENTO_REQUIERE_SUPERVISOR" ? undefined : data.error,
              descuentoPct: data.descuentoSolicitadoPct,
              maxPct: data.descuentoMaxPct,
            })
            setProcesando(false)
            return
          }
          if (!res.ok) {
            const extra =
              data.disponible != null
                ? ` (disponible: ${Number(data.disponible).toLocaleString("es-AR")})`
                : ""
            const errorMsg = data.error || (data.detalles ? JSON.stringify(data.detalles) : "Error al procesar la venta")
            setError(errorMsg + extra)
            toast({
              variant: "destructive",
              title: "No se pudo realizar el cobro",
              description: errorMsg + extra,
            })
            setProcesando(false)
            return
          }
        } catch {
          isOfflineMode = true
        }
      }

      if (isOfflineMode) {
        if (tipoFactura !== "ticket") {
          setError("No hay conexión a internet. Para vender offline, seleccioná tipo de comprobante 'Ticket' (sin CAE).")
          return
        }

        const offlineId = await addOfflineSale({
          clienteId: clienteId ?? undefined,
          mesaId: indicesCobro ? undefined : (mesaId ?? undefined),
          tipoFactura: "ticket",
          lineas: itemsVenta.map((i) => ({
            productoId: i.productoId,
            descripcion: i.descripcion,
            cantidad: i.cantidad,
            precioUnitario: i.precio,
            porcentajeIva: i.porcentajeIva,
            descuento: i.descuento,
          })),
          pagos,
          descuentoGlobal,
          propina: indicesCobro ? 0 : propina,
          total,
          observaciones: "Venta POS offline-first",
        })

        data = {
          facturaId: null,
          numeroCompleto: `TK-OFFLINE-${String(offlineId).slice(0, 8)}`,
          total: total,
          vuelto: vuelto,
          cae: undefined,
          vencimientoCAE: undefined,
          qrBase64: undefined,
          afipError: undefined,
          esFce: false,
          esExportacion: false,
          modalidadAuth: "OFFLINE",
          pendienteCae: false,
          tipo: "TK",
        }
        beepEscaneoOk()
        toast({
          title: "Venta guardada offline",
          description: "Quedó en IndexedDB. Se sincroniza al volver la conexión.",
        })
      }

      // Computar desglose IVA desde el carrito para mostrar en ticket con precisión decimal
      const ivaMap = new Map<number, { netoCents: number; ivaCents: number }>()
      for (const item of itemsVenta) {
        const base = item.precio * item.cantidad * (1 - (item.descuento + descuentoGlobal) / 100)
        const neto = base / (1 + item.porcentajeIva / 100)
        const ivaAmt = base - neto
        const existing = ivaMap.get(item.porcentajeIva)
        if (existing) { 
          existing.netoCents += Math.round(neto * 100)
          existing.ivaCents += Math.round(ivaAmt * 100)
        }
        else ivaMap.set(item.porcentajeIva, { netoCents: Math.round(neto * 100), ivaCents: Math.round(ivaAmt * 100) })
      }
      const ivaDesglose = [...ivaMap.entries()]
        .filter(([, v]) => v.ivaCents > 0)
        .sort(([a], [b]) => b - a)
        .map(([pct, v]) => ({
          pct: `${pct}%`,
          neto: v.netoCents / 100,
          iva: v.ivaCents / 100,
        }))

      const esTicketVenta = tipoFactura === "ticket"
      setVentaExitosa({
        facturaId: data.facturaId,
        numeroCompleto: data.numeroCompleto,
        total: data.total,
        vuelto: data.vuelto,
        cae: data.cae,
        vencimientoCAE: data.vencimientoCAE,
        qrBase64: data.qrBase64,
        afipError: data.afipError,
        esFce: data.esFce,
        esExportacion: data.esExportacion,
        modalidadAuth: data.modalidadAuth,
        pendienteCae: data.pendienteCae,
        esTicket: esTicketVenta,
        tipo: data.tipo,
        ivaDesglose,
        lineas: itemsVenta.map((i) => ({
          descripcion: i.descripcion,
          cantidad: i.cantidad,
          precio: i.precio,
        })),
        medioPago: pagos[0]?.medio,
        empresaNombre,
      })
      if (data.facturaId) void cargarTicketLegal(data.facturaId)
      setNumpadAbierto(false)
      localStorage.removeItem(POS_DRAFT_KEY)

      if (indicesCobro?.length) {
        setCarrito((prev) => prev.filter((_, idx) => !indicesCobro.includes(idx)))
        setIndicesCobro(null)
        setIndicesSeleccionados(new Set())
      } else {
        setPropina(0)
      }

      if (
        imprimirAuto &&
        data.facturaId &&
        (salidaComprobante === "impresora" || salidaComprobante === "ambos")
      ) {
        setTimeout(async () => {
          try {
            const res = await fetch("/api/impresion/imprimir-ticket", {
              method: "POST",
              headers: { "Content-Type": "application/json", ...authH() },
              body: JSON.stringify({ facturaId: data.facturaId }),
            })
            if (res.ok) {
              toast({ title: "Ticket impreso", description: "Impresión automática" })
            }
          } catch { /* silent */ }
        }, 400)
      }
      if (pagos.some((p) => p.medio === "cuenta_corriente")) {
        toast({ title: "Fiado registrado", description: "Se notificó por email/WhatsApp si está configurado" })
        cargarClientes()
      }

      // Recargar productos y caja después de venta exitosa
      cargarProductos(busqueda)
      verificarCaja()

    } catch {
      setError("Error de conexión. Verificá la red e intentá de nuevo.")
    } finally {
      setProcesando(false)
    }
  }

  useEffect(() => {
    if (!mpQrRef || mpQrAprobado) return
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/pos/mercadopago-qr?ref=${encodeURIComponent(mpQrRef)}`, {
          headers: authH(),
        })
        if (!res.ok) return
        const data = await res.json()
        if (data.aprobado) {
          setMpQrAprobado(true)
          setPagos((ps) => ps.map((p, i) => (i === 0 ? { ...p, medio: "qr", monto: data.monto ?? total } : p)))
          toast({ title: "Pago MP confirmado", description: "Podés confirmar el cobro" })
        }
      } catch { /* silent */ }
    }, 3000)
    return () => clearInterval(interval)
  }, [mpQrRef, mpQrAprobado, authH, total, toast])

  const cerrarYNuevaVenta = () => {
    setModalCobroOpen(false)
    setVentaExitosa(null)
    setTicketLegal(null)
    setNumpadAbierto(false)
    setIndicesCobro(null)
    setMpQrDataUrl(null)
    setMpQrRef(null)
    setMpQrAprobado(false)
    localStorage.removeItem(POS_DRAFT_KEY)
    vaciarCarrito()
    setClienteId(null)
    toast({ title: "Venta registrada", description: "Lista para la próxima venta" })
    setTimeout(() => searchRef.current?.focus(), 150)
  }

  const imprimirFiscal = async () => {
    if (!ventaExitosa?.facturaId) {
      window.print()
      return
    }
    setImprimiendoFiscal(true)
    try {
      const res = await fetch("/api/impresion/imprimir-ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authH() },
        body: JSON.stringify({ facturaId: ventaExitosa.facturaId }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast({
          variant: "destructive",
          title: "Impresión fiscal",
          description: data.error ?? "No se pudo imprimir. Usá impresión navegador.",
        })
        window.print()
        return
      }
      toast({ title: "Ticket enviado", description: data.mensaje ?? "Impresora fiscal" })
    } catch {
      toast({
        variant: "destructive",
        title: "Sin conexión",
        description: "Usando impresión del navegador",
      })
      window.print()
    } finally {
      setImprimiendoFiscal(false)
    }
  }

  const afipDisponible = afipStatus?.semaforo !== "error"
  const clienteActivo = clientes.find((c) => c.id === clienteId)
  const deudaClientePos = clienteActivo
    ? Math.max(0, -(Number(clienteActivo.saldoCuentaCorriente ?? 0)))
    : 0
  const creditoDispPos =
    clienteActivo && Number(clienteActivo.limiteCredito ?? 0) > 0
      ? Math.max(0, Number(clienteActivo.limiteCredito) - deudaClientePos)
      : null
  const tipoSugerido = clienteActivo
    ? tipoFacturaSugerido(clienteActivo.condicionIva)
    : "B"

  const policyComprobante = useMemo(
    () =>
      resolvePosComprobante({
        modoComprobante,
        tipoDefaultAfip,
        tipoSugeridoCliente: tipoSugerido,
        permitirTicketSinAfip,
        afipDisponible: afipDisponible !== false,
        offline: typeof navigator !== "undefined" ? !navigator.onLine : false,
        tipoElegido: tipoFactura,
        tipoManual,
      }),
    [
      modoComprobante,
      tipoDefaultAfip,
      tipoSugerido,
      permitirTicketSinAfip,
      afipDisponible,
      tipoFactura,
      tipoManual,
    ],
  )

  useEffect(() => {
    setTiposComprobantePermitidos(policyComprobante.tiposPermitidos as TipoFactura[])
    setSelectorTipoBloqueado(policyComprobante.selectorBloqueado)
    setEtiquetaModoFiscal(policyComprobante.etiquetaModo)
    if (!tipoManual && policyComprobante.tipoEfectivo !== tipoFactura) {
      setTipoFactura(policyComprobante.tipoEfectivo as TipoFactura)
    } else if (
      tipoManual &&
      !policyComprobante.tiposPermitidos.includes(tipoFactura)
    ) {
      setTipoFactura(policyComprobante.tipoEfectivo as TipoFactura)
      setTipoManual(false)
    }
  }, [policyComprobante, tipoManual, tipoFactura])

  const afipBloqueaFiscal =
    policyComprobante.requiereAfip &&
    afipStatus?.semaforo === "error" &&
    !permitirTicketSinAfip

  const tipoMismatch =
    tipoFactura !== "ticket" && clienteActivo && tipoFactura !== tipoSugerido
  const requiereFce =
    tipoFactura !== "ticket" &&
    clienteActivo?.esGranEmpresa &&
    total >= umbralMipyme

  // ──────────────────────────────────────────────────────────────
  // Carga desde mesa
  // ──────────────────────────────────────────────────────────────
  const cargarDesdemesa = (mesa: Mesa) => {
    setMesaId(mesa.id)
    const comanda = mesa.comandas[0]
    if (comanda) {
      setCarrito(
        comanda.lineas.map((l) => ({
          productoId: 0,
          descripcion: l.nombre,
          precio: Number(l.precio),
          cantidad: l.cantidad,
          porcentajeIva: 21,
          descuento: 0,
        }))
      )
    }
    setModalMesasOpen(false)
  }

  // ──────────────────────────────────────────────────────────────
  // Render helpers
  // ──────────────────────────────────────────────────────────────
  const productosFiltrados = productosVisibles

  const fmt = (n: number) => n.toLocaleString("es-AR", { minimumFractionDigits: 2 })

  const clientesOrdenados = useMemo(() => ordenarClientesPos(clientes), [clientes])

  const alertasPos = useMemo(() => {
    const items: PosAlertItem[] = []
    if (cajaOk === false) {
      items.push({
        id: "caja",
        severity: "error",
        mensaje: mensajeCajaBloqueada(cajaMotivo),
        accion: cajaMotivo === "cerrada"
          ? { label: "Abrir caja", href: "/dashboard/caja" }
          : cajaMotivo === "auth"
            ? { label: "Iniciar sesión", href: "/login" }
            : undefined,
      })
    }
    if (afipBloqueaFiscal || afipStatus?.certificadosConfigurados === false) {
      items.push({
        id: "afip",
        severity: afipBloqueaFiscal ? "error" : "info",
        mensaje: "Podés cobrar con ticket interno. La factura electrónica se pacta con quien tenga acceso a ARCA.",
        accion: { label: "Pactar certificado ARCA", onClick: () => setPactarArcaOpen(true) },
      })
    }
    if (requiereFce) {
      items.push({
        id: "fce",
        severity: "warning",
        mensaje: `Gran Empresa ≥ $${umbralMipyme.toLocaleString("es-AR")} → FCE MiPyME`,
        accion: { label: "Config FCE", href: "/dashboard/configuracion?seccion=fiscal" },
      })
    }
    if (tipoMismatch) {
      items.push({
        id: "tipo",
        severity: "info",
        mensaje: `Sugerido: Factura ${tipoSugerido}`,
        inline: (
          <button
            type="button"
            className="ml-1 underline text-primary text-[11px] shrink-0"
            onClick={() => {
              setTipoFactura(tipoSugerido)
              setTipoManual(false)
            }}
          >
            Aplicar
          </button>
        ),
      })
    }
    return items
  }, [cajaOk, cajaMotivo, afipBloqueaFiscal, afipStatus?.certificadosConfigurados, requiereFce, tipoMismatch, tipoSugerido, umbralMipyme])

  // ──────────────────────────────────────────────────────────────
  // RENDER
  // ──────────────────────────────────────────────────────────────
  return (
    <div className={`flex flex-col h-full min-h-0 overflow-hidden relative ${modo === "kiosko" ? "bg-black text-white" : ""}`}>
      <PactarImplementacionArca
        hideTrigger
        open={pactarArcaOpen}
        onOpenChange={setPactarArcaOpen}
        defaultArca
        defaultWhatsapp
        pagina="/dashboard/pos"
      />
      {cajaOk === false && cajaMotivo === "cerrada" && (
        <div className="absolute inset-0 z-[100] flex items-center justify-center bg-background/85 backdrop-blur-md p-4">
          <div className="p-6 sm:p-8 max-w-md w-full bg-card border rounded-lg space-y-5 text-left">
            <div className="text-center space-y-1.5">
              <div className="h-14 w-14 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto mb-2">
                <Unlock className="h-7 w-7" />
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight">Apertura de Caja</h2>
              <p className="text-muted-foreground text-xs sm:text-sm">Iniciá el turno para comenzar a cobrar y emitir tickets en el Punto de Venta.</p>
            </div>

            {abrirCajaError && (
              <div className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
                {abrirCajaError}
              </div>
            )}

            <div className="space-y-3">
              {cajaTiposPos.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="pos-caja-tipo" className="text-xs font-semibold">Caja</Label>
                  <select
                    id="pos-caja-tipo"
                    className="w-full h-11 rounded-md border bg-background px-3 text-base"
                    value={abrirCajaTipoId}
                    onChange={(e) => setAbrirCajaTipoId(e.target.value)}
                  >
                    <option value="">Elegí qué caja abrir</option>
                    {cajaTiposPos.map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="pos-saldo-inicial" className="text-xs font-semibold">Fondo inicial en efectivo ($ ARS)</Label>
                <Input
                  id="pos-saldo-inicial"
                  type="number"
                  min={0}
                  step="100"
                  placeholder="0.00"
                  value={abrirCajaSaldoInicial}
                  onChange={(e) => setAbrirCajaSaldoInicial(e.target.value)}
                  className="font-bold text-base h-11"
                />
                <div className="flex gap-1.5 pt-1">
                  {["0", "5000", "10000", "20000"].map((s) => (
                    <Button
                      key={s}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs flex-1"
                      onClick={() => setAbrirCajaSaldoInicial(s)}
                    >
                      ${parseInt(s).toLocaleString("es-AR")}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Turno de trabajo</Label>
                <Select value={abrirCajaTurno} onValueChange={(v) => setAbrirCajaTurno(v as "mañana" | "tarde" | "noche")}>
                  <SelectTrigger className="h-10 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mañana">Turno Mañana</SelectItem>
                    <SelectItem value="tarde">Turno Tarde</SelectItem>
                    <SelectItem value="noche">Turno Noche</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <Button
              size="lg"
              className="w-full h-12 text-sm font-bold"
              onClick={abrirCajaInSitu}
              disabled={abrirCajaLoading || (cajaTiposPos.length > 0 && !abrirCajaTipoId)}
            >
              {abrirCajaLoading ? "Abriendo caja..." : "Abrir Caja y Comenzar a Vender"}
            </Button>

            <div className="text-center">
              <Link href="/dashboard/caja" className="text-xs text-muted-foreground hover:text-foreground underline">
                Ver módulo completo de Caja & Arqueo
              </Link>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @media print {
          @page { margin: 0; size: 80mm auto; }
          body * { visibility: hidden; }
          #ticket-print, #ticket-print * { visibility: visible; }
          #ticket-print { position: absolute; left: 0; top: 0; width: 80mm; padding: 5mm; font-family: monospace; font-size: 12px; }
          .hide-on-print { display: none !important; }
        }
      `}</style>

      {/* ── TOPBAR POS (minimalista, 1 sola línea) ───────────── */}
      <div className={`flex items-center gap-2 px-3 sm:px-4 py-2 border-b shrink-0 ${modo === "kiosko" ? "bg-gray-900 border-gray-700" : "bg-background"}`}>
        {/* Selector de modo */}
        <div className="flex rounded-lg border overflow-hidden shrink-0">
          {([
            { key: "mostrador", icon: Store, label: "Mostrador" },
            { key: "mesa", icon: UtensilsCrossed, label: "Mesa" },
            { key: "kiosko", icon: Monitor, label: "Kiosko" },
          ] as { key: ModoPos; icon: React.ElementType; label: string }[]).map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              onClick={() => setModo(key)}
              className={`${posLayout.topbar.modeButtonClass} ${
                modo === key
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted text-muted-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
              {posLayout.topbar.showModeText && <span>{label}</span>}
            </button>
          ))}
        </div>

        {/* Comprobante */}
        <Select
          value={tipoFactura}
          onValueChange={(v) => {
            setTipoManual(true)
            setTipoFactura(v as TipoFactura)
          }}
          disabled={selectorTipoBloqueado}
        >
          <SelectTrigger
            className="w-[8.5rem] sm:w-40 h-8 text-xs shrink-0"
            title={selectorTipoBloqueado ? `${etiquetaModoFiscal} (fijado por configuración)` : "Tipo de comprobante"}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {tiposComprobantePermitidos.includes("ticket") && (
              <SelectItem value="ticket">Ticket (sin CAE)</SelectItem>
            )}
            {tiposComprobantePermitidos.includes("B") && (
              <SelectItem value="B">Factura B · AFIP</SelectItem>
            )}
            {tiposComprobantePermitidos.includes("A") && (
              <SelectItem value="A">Factura A · AFIP</SelectItem>
            )}
            {tiposComprobantePermitidos.includes("C") && (
              <SelectItem value="C">Factura C · AFIP</SelectItem>
            )}
          </SelectContent>
        </Select>

        {/* Estado + acciones agrupadas */}
        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          {!isOnline && (
            <Badge variant="destructive" className="text-xs gap-1">
              <WifiOff className="h-3 w-3" />
              Offline
            </Badge>
          )}
          {isOnline && ventasOfflineCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1 border-amber-500/40 text-amber-700"
              disabled={sincronizando}
              onClick={() => void sincronizarOffline()}
            >
              {sincronizando ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : (
                <CloudUpload className="h-3 w-3" />
              )}
              Sync {ventasOfflineCount}
            </Button>
          )}
          {cajaOk && cajasAbiertas.length > 1 && (
            <select
              aria-label="Caja de la venta"
              className="h-8 min-w-[7rem] max-w-[9.5rem] rounded-md border bg-background px-2 text-xs font-medium"
              value={cajaId ?? ""}
              onChange={(e) => setCajaId(Number(e.target.value))}
            >
              {cajasAbiertas.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          )}
          {cajaOk === null ? (
            <Badge variant="outline" className="text-xs">Caja...</Badge>
          ) : cajaOk ? (
            <Badge className="bg-emerald-600 hover:bg-emerald-600 text-xs gap-1 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
              Caja OK
            </Badge>
          ) : (
            <Badge variant="destructive" className="text-xs gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
              {labelCajaBadge(cajaOk, cajaMotivo)}
            </Badge>
          )}
          {afipStatus && afipStatus.semaforo !== "ok" && (
            <Badge
              variant="outline"
              className={`hidden md:inline-flex text-xs gap-1 ${
                afipStatus.semaforo === "atencion"
                  ? "border-amber-500/40 text-amber-700 bg-amber-500/10"
                  : "border-destructive/40 text-destructive bg-destructive/10"
              }`}
              title={etiquetaModoFiscal}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${afipStatus.semaforo === "atencion" ? "bg-amber-500" : "bg-destructive"}`} />
              {afipStatus.label}
            </Badge>
          )}

          <PosVentasHoyDrawer authHeaders={authH} onAnulada={verificarCaja} />
          <PosPendientesDrawer authHeaders={authH} onRefreshStatus={verificarCaja} />

          {/* Menú Caja y turno */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                <Wallet className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Caja</span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
                Control de caja y turno{ventasHoy > 0 ? ` · ${ventasHoy} venta${ventasHoy !== 1 ? "s" : ""} hoy` : ""}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/caja" className="flex items-start gap-2.5 py-2 cursor-pointer">
                  <Wallet className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <div className="text-sm font-medium">Arqueo y movimientos</div>
                    <div className="text-xs text-muted-foreground">Abrir caja, retiros e ingresos de efectivo</div>
                  </div>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/pos/cierre" className="flex items-start gap-2.5 py-2 cursor-pointer">
                  <Lock className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <div className="text-sm font-medium">Cierre X / Z</div>
                    <div className="text-xs text-muted-foreground">Resumen del turno y cierre diario</div>
                  </div>
                </Link>
              </DropdownMenuItem>
              {fiadoActivo && posLayout.topbar.showFiadoLink && (
                <DropdownMenuItem asChild>
                  <Link href="/dashboard/fiado" className="flex items-start gap-2.5 py-2 cursor-pointer">
                    <BookOpen className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                    <div>
                      <div className="text-sm font-medium">Libreta Fiado</div>
                      <div className="text-xs text-muted-foreground">Cuenta corriente y cobros pendientes</div>
                    </div>
                  </Link>
                </DropdownMenuItem>
              )}
              {envasesActivo && (
                <DropdownMenuItem
                  onClick={() => setEnvasesDialogOpen(true)}
                  className="flex items-start gap-2.5 py-2 cursor-pointer"
                >
                  <Package className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <div className="text-sm font-medium">Envases retornables</div>
                    <div className="text-xs text-muted-foreground">Registrar entregas y devoluciones</div>
                  </div>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={verificarCaja} className="gap-2 cursor-pointer">
                <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Actualizar estado de caja</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Menú Ajustes POS (parametrización y herramientas) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                <Settings className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Ajustes</span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
                Parametrización del mostrador
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/pos/config" className="flex items-start gap-2.5 py-2 cursor-pointer">
                  <Settings className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <div className="text-sm font-medium">Configurar botones rápidos (PLU)</div>
                    <div className="text-xs text-muted-foreground">Elegí productos frecuentes y colores</div>
                  </div>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  setMostrarAccesosRapidos((prev) => {
                    const next = !prev
                    if (typeof window !== "undefined") localStorage.setItem("pos_show_plu_bar", String(next))
                    return next
                  })
                }
                className="flex items-start gap-2.5 py-2 cursor-pointer"
              >
                <BarChart3 className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                <div className="flex-1">
                  <div className="text-sm font-medium">
                    {mostrarAccesosRapidos ? "Ocultar barra de acceso rápido" : "Mostrar barra de acceso rápido"}
                  </div>
                  <div className="text-xs text-muted-foreground">Botones directos sobre la grilla</div>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  setModoBalanza((m) => {
                    const next = m === "price" ? "weight" : "price"
                    if (typeof window !== "undefined") localStorage.setItem("pos_scale_mode", next)
                    toast({
                      title: "Balanza EAN-13",
                      description: `Modo: ${next === "price" ? "Importe ($)" : "Peso (kg)"}`,
                      duration: 1800,
                    })
                    return next
                  })
                }
                className="flex items-start gap-2.5 py-2 cursor-pointer"
              >
                <Scale className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                <div>
                  <div className="text-sm font-medium">
                    Balanza EAN-13: {modoBalanza === "price" ? "Importe ($)" : "Peso (kg)"}
                  </div>
                  <div className="text-xs text-muted-foreground">Tocá para alternar cómo lee códigos de balanza</div>
                </div>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/almacen" className="flex items-start gap-2.5 py-2 cursor-pointer">
                  <Store className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <div className="text-sm font-medium">Catálogo y almacén</div>
                    <div className="text-xs text-muted-foreground">Precios, stock y carga de productos</div>
                  </div>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/almacen/guia" className="flex items-start gap-2.5 py-2 cursor-pointer">
                  <BookOpen className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <div className="text-sm font-medium">Guía rápida de mostrador</div>
                    <div className="text-xs text-muted-foreground">Atajos: / buscar · F2 efectivo · F12 cobrar</div>
                  </div>
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <PosAlertStrip alertas={alertasPos} />

      {/* ── BODY ────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ══ PANEL IZQUIERDO: Productos ══════════════════════ */}
        <div className={`flex flex-col ${posLayout.carrito.productosPanelClass} border-r overflow-hidden`}>

          {/* Búsqueda */}
          <div className="flex gap-2 px-3 py-2 shrink-0 border-b">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                ref={searchRef}
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                  if (e.key === "Enter" && productosFiltrados.length === 1) {
                    clicProducto(productosFiltrados[0])
                    setBusqueda("")
                  }
                }}
                placeholder="Buscar producto o escanear…"
                className={`pl-9 ${posLayout.productos.searchInputClass}`}
              />
              {busqueda && (
                <button
                  onClick={() => setBusqueda("")}
                  className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <PosBarcodeCamera onScan={buscarYAgregarCodigo} disabled={modalCobroOpen} />
            {modo === "mesa" && (
              <Button variant="outline" size="sm" onClick={() => { cargarMesas(); setModalMesasOpen(true) }}>
                <UtensilsCrossed className="h-4 w-4 mr-1" />
                {mesaId ? `Mesa ${mesas.find(m => m.id === mesaId)?.numero ?? "?"}` : "Elegir mesa"}
              </Button>
            )}
          </div>

          {mostrarAccesosRapidos && (
            <PosPluBar
              authHeaders={authH}
              onAgregar={(p) =>
                agregarProducto({
                  id: p.id,
                  nombre: p.nombre,
                  codigo: "",
                  precioVenta: p.precioVenta,
                  porcentajeIva: p.porcentajeIva,
                  stock: p.stock,
                })
              }
            />
          )}

          {/* Categorías (solo las que tienen productos cargados) */}
          {categoriasVisibles.length > 1 && (
            <div className="flex gap-1.5 px-3 py-2 overflow-x-auto shrink-0 border-b scrollbar-thin">
              <button
                onClick={() => setCategoriaActiva("all")}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors touch-manipulation ${
                  categoriaActiva === "all"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted hover:bg-muted/80"
                }`}
              >
                Todos
              </button>
              {categoriasVisibles.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategoriaActiva(cat.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors touch-manipulation ${
                    categoriaActiva === cat.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted hover:bg-muted/80"
                  }`}
                >
                  {cat.nombre}
                </button>
              ))}
            </div>
          )}

          {/* Grilla de productos */}
          <ScrollArea className="flex-1">
            <div className={`grid gap-2 p-3 ${posLayout.productos.scrollPaddingClass} ${posLayout.productos.gridClass}`}>
              {cargandoProductos ? (
                Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="h-20 rounded-lg bg-muted animate-pulse" />
                ))
              ) : productosFiltrados.length === 0 ? (
                <div className="col-span-full text-center py-12 text-muted-foreground space-y-3">
                  <ScanLine className="h-10 w-10 mx-auto opacity-40 text-muted-foreground" />
                  <p className="text-sm font-medium">Sin productos{busqueda ? ` para "${busqueda}"` : ""}</p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <Link href="/dashboard/productos">
                      <Button variant="outline" size="sm" className="text-xs gap-1">
                        <Plus className="h-3.5 w-3.5" />
                        Crear / Importar Productos
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : (
                productosFiltrados.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => clicProducto(p)}
                    disabled={p.stock <= 0 && !p.esPlato}
                    className={`
                      flex flex-col items-center justify-center rounded-lg border-2 transition-all
                      text-center p-2 gap-1 select-none
                      ${posLayout.productos.cardMinHeightClass}
                      touch-manipulation active:scale-[0.97]
                      ${p.stock <= 0 && !p.esPlato
                        ? "opacity-40 cursor-not-allowed border-dashed"
                        : "border-border hover:border-primary hover:bg-primary/5 active:scale-95 cursor-pointer"
                      }
                    `}
                  >
                    <span className={`font-semibold leading-tight ${modo === "kiosko" ? "text-sm" : "text-xs"} line-clamp-2`}>
                      {p.nombre}
                    </span>
                    <span className={`font-bold text-primary ${modo === "kiosko" ? "text-lg" : "text-sm"}`}>
                      ${fmt(p.precioVenta)}
                    </span>
                    {p.stock <= 0 && !p.esPlato && (
                      <span className="text-[10px] text-destructive">Sin stock</span>
                    )}
                    {p.stock > 0 && p.stock <= 3 && (
                      <span className="text-[10px] text-amber-500">Últimas {p.stock}</span>
                    )}
                    {catalogoGrupos?.variantes.some((g) => g.variantes[0]?.id === p.id) && (
                      <Badge variant="secondary" className="text-[9px] h-4">Variantes</Badge>
                    )}
                    {catalogoGrupos?.productoIdsCombo.includes(p.id) && (
                      <Badge variant="outline" className="text-[9px] h-4">Combo</Badge>
                    )}
                  </button>
                ))
              )}
            </div>
          </ScrollArea>
        </div>

        {/* ══ PANEL DERECHO: Carrito ═══════════════════════════ */}
        {modo !== "kiosko" && posLayout.carrito.showSidePanel && (
          <div className={posLayout.carrito.cartPanelClass}>

            {posLayout.carrito.showPendientesPanel && (
            <PosPendientesPanel
              cajaOk={cajaOk}
              cajaMotivo={cajaMotivo}
              onRecuperar={recuperarVenta}
              onSuspender={suspenderVenta}
              puedeSuspender={carrito.length > 0}
            />
            )}

            {/* Header carrito */}
            <div className="flex items-center justify-between px-4 py-2 border-b shrink-0">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4" />
                <span className="font-semibold text-sm">
                  Carrito {carrito.length > 0 && <Badge variant="secondary">{carrito.length}</Badge>}
                </span>
              </div>
              {carrito.length > 0 && (
                <Button variant="ghost" size="sm" onClick={vaciarCarrito} className="h-7 text-xs text-muted-foreground">
                  <X className="h-3 w-3 mr-1" />Vaciar
                </Button>
              )}
            </div>

            {/* Cliente */}
            <div className="px-3 py-2 border-b shrink-0">
              <Select
                value={clienteId ? String(clienteId) : "__cf__"}
                onValueChange={(v) => setClienteId(v === "__cf__" ? null : Number(v))}
              >
                <SelectTrigger className="h-8 text-xs">
                  <User className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                  <SelectValue placeholder="Consumidor Final" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__cf__">Consumidor Final</SelectItem>
                  {clientesOrdenados.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.nombre}
                      {c.fiadoHabilitado && <span className="text-primary ml-1 text-xs">· Fiado</span>}
                      {c.condicionIva && <span className="text-muted-foreground ml-1 text-xs">({c.condicionIva})</span>}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {clienteActivo?.fiadoHabilitado && (
                <p className="text-[10px] text-muted-foreground mt-1.5">
                  Fiado activo
                  {creditoDispPos != null && (
                    <> · Disp. ${creditoDispPos.toLocaleString("es-AR")}</>
                  )}
                  {deudaClientePos > 0 && (
                    <span className="text-red-600"> · Debe ${deudaClientePos.toLocaleString("es-AR")}</span>
                  )}
                </p>
              )}
            </div>

            {/* Items del carrito */}
            <ScrollArea className="flex-1">
              {carrito.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
                  <ShoppingCart className="h-8 w-8 mb-2 opacity-30" />
                  <p className="text-xs">Tocá un producto para agregarlo</p>
                  <p className="text-xs opacity-60 mt-1">Atajos: <kbd className="px-1 rounded bg-muted">/</kbd> buscar · <kbd className="px-1 rounded bg-muted">F12</kbd> cobrar</p>
                </div>
              ) : (
                <div className="px-3 py-2 space-y-1.5">
                  {carrito.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 bg-background rounded-lg px-2 py-1.5 border"
                    >
                      {modo === "mesa" && (
                        <input
                          type="checkbox"
                          className="h-4 w-4 shrink-0"
                          checked={indicesSeleccionados.has(idx)}
                          onChange={(e) => {
                            setIndicesSeleccionados((prev) => {
                              const next = new Set(prev)
                              if (e.target.checked) next.add(idx)
                              else next.delete(idx)
                              return next
                            })
                          }}
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium truncate">{item.descripcion}</p>
                        <p className="text-xs text-muted-foreground">${fmt(item.precio)} c/u</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost" size="icon"
                          className="h-6 w-6"
                          onClick={() => cambiarCantidad(idx, -1)}
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="text-sm font-bold w-6 text-center">{item.cantidad}</span>
                        <Button
                          variant="ghost" size="icon"
                          className="h-6 w-6"
                          onClick={() => cambiarCantidad(idx, 1)}
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                      <span className="text-sm font-bold w-20 text-right shrink-0">
                        ${fmt(item.precio * item.cantidad)}
                      </span>
                      <Button
                        variant="ghost" size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                        onClick={() => eliminarItem(idx)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>

            {/* Descuento global */}
            {carrito.length > 0 && (
              <div className="px-3 py-1.5 border-t shrink-0">
                <div className="flex items-center gap-2">
                  <Percent className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Desc. global:</span>
                  <div className="flex items-center gap-1 ml-auto">
                    {[0, 5, 10, 15, 20].map((d) => (
                      <button
                        key={d}
                        onClick={() => setDescuentoGlobal(d)}
                        className={`px-1.5 py-0.5 rounded text-xs font-medium transition-colors ${
                          descuentoGlobal === d
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted hover:bg-muted/80"
                        }`}
                      >
                        {d}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Totales */}
            <div className="px-4 py-3 border-t bg-background shrink-0 space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Subtotal neto</span>
                <span>${fmt(subtotal)}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>IVA</span>
                <span>${fmt(iva)}</span>
              </div>
              {descuentoGlobal > 0 && (
                <div className="flex justify-between text-xs text-green-600">
                  <span>Descuento {descuentoGlobal}%</span>
                  <span>incluido</span>
                </div>
              )}
              {propina > 0 && (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Propina</span>
                  <span>${fmt(propina)}</span>
                </div>
              )}
              <Separator className="my-1" />
              <div className="flex justify-between items-baseline font-black py-1">
                <span className="text-muted-foreground text-xs font-extrabold tracking-wider">TOTAL</span>
                <span className="text-primary font-black tracking-tight text-2xl md:text-3xl lg:text-4xl">${fmt(total)}</span>
              </div>
            </div>

            {/* Botones cobrar / fiar */}
            <div className="px-3 pb-3 shrink-0 space-y-2">
              {modo === "mesa" && indicesSeleccionados.size > 0 && (
                <Button
                  variant="secondary"
                  className="w-full h-11 text-sm font-bold"
                  onClick={() =>
                    abrirCobro({ indices: [...indicesSeleccionados] })
                  }
                >
                  Cobrar selección ({indicesSeleccionados.size})
                </Button>
              )}
              {fiadoActivo &&
                clienteActivo?.fiadoHabilitado &&
                carrito.length > 0 &&
                (creditoDispPos == null || creditoDispPos >= total) && (
                  <Button
                    variant="outline"
                    className="w-full h-12 font-bold border-primary text-primary"
                    disabled={!cajaOk || afipBloqueaFiscal}
                    onClick={abrirCobroFiado}
                  >
                    <Wallet className="h-5 w-5 mr-2" />
                    FIAR ${fmt(total)}
                  </Button>
                )}
              <Button
                className="w-full h-14 text-lg font-extrabold tracking-wide touch-target"
                disabled={carrito.length === 0 || !cajaOk || afipBloqueaFiscal}
                onClick={() => abrirCobro()}
              >
                <CreditCard className="h-6 w-6 mr-2 shrink-0" />
                <span>COBRAR ${fmt(total)}</span>
                <kbd className="ml-auto text-xs opacity-75 font-mono px-2 py-0.5 rounded bg-primary-foreground/20 border border-primary-foreground/30 hidden sm:inline-block">F12</kbd>
              </Button>
              {!cajaOk && carrito.length > 0 && (
                <p className="text-xs text-destructive text-center mt-1">
                  {mensajeCajaBloqueada(cajaMotivo)}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Barra inferior móvil / tablet */}
        {modo !== "kiosko" && posLayout.carrito.showBottomBar && (
          <div className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/90 px-2 py-1.5 pb-[max(0.35rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-1.5 max-w-lg mx-auto">
              <button
                type="button"
                onClick={() => setCartSheetOpen(true)}
                className="flex items-center gap-2 min-h-[44px] px-2.5 rounded-lg border bg-card flex-1 touch-manipulation active:scale-[0.98]"
              >
                <ShoppingCart className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="text-left min-w-0">
                  <p className="text-[10px] text-muted-foreground leading-none">
                    {carrito.length === 0 ? "Carrito" : `${carrito.reduce((s, i) => s + i.cantidad, 0)} ítems`}
                  </p>
                  <p className="font-bold text-sm leading-tight">${fmt(total)}</p>
                </div>
              </button>
              {fiadoActivo &&
                clienteActivo?.fiadoHabilitado &&
                carrito.length > 0 &&
                (creditoDispPos == null || creditoDispPos >= total) && (
                  <Button
                    variant="outline"
                    className="h-11 px-3 text-xs font-bold shrink-0 border-primary text-primary"
                    onClick={abrirCobroFiado}
                    disabled={!cajaOk || afipBloqueaFiscal}
                  >
                    FIAR
                  </Button>
                )}
              <Button
                className="h-11 px-4 text-sm font-bold shrink-0"
                onClick={() => abrirCobro()}
                disabled={carrito.length === 0 || !cajaOk || afipBloqueaFiscal}
              >
                COBRAR
              </Button>
            </div>
          </div>
        )}

        {/* Kiosko: barra clásica */}
        {modo === "kiosko" && (
          <div className="fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-700 px-4 py-3 flex items-center gap-4 z-50 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-2 text-white">
              <ShoppingCart className="h-5 w-5" />
              <span className="text-sm">{carrito.reduce((s, i) => s + i.cantidad, 0)} items</span>
            </div>
            <span className="text-white font-bold text-xl ml-auto">${fmt(total)}</span>
            <Button className="h-12 px-8 text-base font-bold touch-manipulation" onClick={() => abrirCobro()} disabled={!cajaOk || afipBloqueaFiscal}>
              COBRAR
            </Button>
            <Button variant="ghost" className="h-12 w-12 text-gray-400 touch-manipulation" onClick={vaciarCarrito}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {posLayout.carrito.showCartSheet && (
      <PosCartSheet
        open={cartSheetOpen}
        onOpenChange={setCartSheetOpen}
        sheetHeightClass={posLayout.cobro.sheetHeightClass}
        carrito={carrito}
        clientes={clientes}
        clienteId={clienteId}
        onClienteChange={setClienteId}
        descuentoGlobal={descuentoGlobal}
        onDescuentoChange={setDescuentoGlobal}
        subtotal={subtotal}
        iva={iva}
        total={total}
        fmt={fmt}
        onCantidad={cambiarCantidad}
        onEliminar={eliminarItem}
        onVaciar={vaciarCarrito}
        onCobrar={() => abrirCobro()}
        onFiar={abrirCobroFiado}
        cajaOk={cajaOk}
        cajaMotivo={cajaMotivo}
        afipBloqueaFiscal={afipBloqueaFiscal}
        fiadoActivo={fiadoActivo}
        creditoDisponible={creditoDispPos}
        deudaCliente={deudaClientePos}
      />
      )}

      {/* ═══ MODAL: Cobro ═══════════════════════════════════════ */}
      <Dialog open={modalCobroOpen} onOpenChange={(open) => { if (!procesando) setModalCobroOpen(open) }}>
        <DialogContent className={posLayout.cobro.dialogClass}>
          <DialogHeader className="shrink-0 pb-2">
            <DialogTitle className="flex items-center gap-2 text-base">
              <CreditCard className="h-4 w-4" />
              {ventaExitosa ? "Listo" : pagos[0]?.medio === "cuenta_corriente" ? "Fiado" : "Cobro"}
            </DialogTitle>
            {!ventaExitosa && (
              <DialogDescription className="text-sm">
                Total: <strong className="text-foreground">${fmt(total)}</strong>
                {clienteActivo && pagos[0]?.medio === "cuenta_corriente" && (
                  <span className="block text-xs mt-0.5">{clienteActivo.nombre}</span>
                )}
              </DialogDescription>
            )}
          </DialogHeader>

          {ventaExitosa ? (
            <div className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 min-h-0 overflow-y-auto space-y-3 py-1 hide-on-print">
                <FiscalEmissionResult
                  data={{
                    success: !!ventaExitosa.cae && !ventaExitosa.pendienteCae,
                    numero: ventaExitosa.numeroCompleto,
                    tipo: ventaExitosa.tipo,
                    cae: ventaExitosa.cae,
                    vencimientoCAE: ventaExitosa.vencimientoCAE,
                    qrBase64: ventaExitosa.qrBase64,
                    error: ventaExitosa.afipError,
                    pendienteCae: ventaExitosa.pendienteCae,
                    esFce: ventaExitosa.esFce,
                    esExportacion: ventaExitosa.esExportacion,
                    esTicket: ventaExitosa.esTicket,
                    modalidadAuth: ventaExitosa.modalidadAuth,
                  } satisfies FiscalEmissionData}
                  title="Venta registrada"
                  className="border-0 shadow-none bg-transparent p-0"
                />
                {ventaExitosa.vuelto > 0.01 && (
                  <p className="text-sm font-bold text-yellow-700 text-center">
                    Vuelto: ${fmt(ventaExitosa.vuelto)}
                  </p>
                )}
                <FiscalOutputActions
                  facturaId={ventaExitosa.facturaId}
                  salidaPreferida={salidaComprobante}
                  onPrintFallback={() => window.print()}
                />
              </div>
              <div id="ticket-print" className="hidden print:block">
                {ticketLegal ? (
                  <FiscalTicketView data={ticketLegal} />
                ) : (
                  <PosTicketTermico
                    empresaNombre={ventaExitosa.empresaNombre ?? empresaNombre}
                    numeroComprobante={ventaExitosa.numeroCompleto}
                    lineas={ventaExitosa.lineas}
                    total={ventaExitosa.total}
                    medioPago={ventaExitosa.medioPago}
                    vuelto={ventaExitosa.vuelto}
                    cae={ventaExitosa.cae}
                    vencimientoCae={ventaExitosa.vencimientoCAE}
                    esTicket={ventaExitosa.esTicket}
                  />
                )}
              </div>
              <div className="shrink-0 flex gap-2 pt-2 border-t hide-on-print">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-11"
                  onClick={() => window.print()}
                >
                  <Printer className="h-4 w-4 mr-1" />
                  Vista previa
                </Button>
                <Button size="sm" className="flex-1 h-11 font-bold" onClick={cerrarYNuevaVenta}>
                  Nueva venta
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col flex-1 min-h-0 gap-2">
              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
                {error && (
                  <Alert variant="destructive" className="py-2">
                    <AlertDescription className="text-xs">{error}</AlertDescription>
                  </Alert>
                )}

                {promosHoy.length > 0 && (
                  <Alert className="py-2 border-[var(--status-success-border)] bg-[var(--status-success-muted)]">
                    <AlertDescription className="text-xs space-y-1">
                      {promosHoy.map((pr) => (
                        <p key={pr.id}>
                          <strong>Promo hoy:</strong> {pr.mensajeCajero}
                        </p>
                      ))}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  {MEDIOS_PAGO.filter((m) => m.key !== "vale" || valesActivo).map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => {
                        if (m.key === "vale" && !valesActivo) return
                        setPagos([{
                          medio: m.key,
                          monto: total,
                          ...(m.key === "vale" ? { numeroVale: "" } : {}),
                        }])
                        setNumpadInput(String(total))
                        setNumpadAbierto(m.key === "efectivo")
                      }}
                      disabled={m.key === "vale" && !valesActivo}
                      title={m.key === "vale" && !valesActivo ? "Activá Vale de dinero en App Store" : undefined}
                      className={`${posLayout.cobro.medioButtonClass} ${m.color} ${
                        pagos[0]?.medio === m.key ? "ring-2 ring-offset-1 ring-white/80" : ""
                      } ${m.key === "vale" && !valesActivo ? "opacity-50 cursor-not-allowed" : ""}`}
                    >
                      <m.icon className="h-4 w-4 mb-0.5" />
                      {m.label}
                    </button>
                  ))}
                </div>

                {fiadoActivo && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full h-9 text-xs border-primary text-primary"
                    onClick={abrirCobroFiado}
                  >
                    <BookOpen className="h-3.5 w-3.5 mr-1" />
                    Fiado — {clienteActivo?.nombre ?? "elegí cliente"}
                  </Button>
                )}

                {!indicesCobro && (
                  <div className="flex items-center gap-2">
                    <Label className="text-xs shrink-0">Propina</Label>
                    <div className="flex gap-1 flex-1">
                      {[0, 10, 15, 20].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          className={`flex-1 h-8 rounded text-xs font-medium ${
                            propina === Math.round(totalSinPropina * pct / 100) && pct > 0
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted"
                          }`}
                          onClick={() =>
                            setPropina(pct === 0 ? 0 : Math.round(totalSinPropina * pct / 100))
                          }
                        >
                          {pct === 0 ? "Sin" : `${pct}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {pagos.some((p) => p.medio === "qr") && (
                  <div className="rounded-lg border p-2 space-y-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full h-8 text-xs"
                      disabled={mpQrLoading}
                      onClick={() => void generarQrMercadoPago()}
                    >
                      {mpQrLoading ? "Generando..." : "Generar QR MercadoPago"}
                    </Button>
                    {mpQrDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mpQrDataUrl} alt="QR MercadoPago" className="mx-auto w-40 h-40" />
                    )}
                    {mpQrAprobado && (
                      <p className="text-xs text-green-600 text-center font-medium">Pago confirmado ✓</p>
                    )}
                  </div>
                )}

                {pagos.map((pago, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={pago.medio}
                        onValueChange={(v) =>
                          setPagos((ps) =>
                            ps.map((p, i) =>
                              i === idx
                                ? { ...p, medio: v, ...(v === "vale" ? { numeroVale: p.numeroVale ?? "" } : {}) }
                                : p,
                            ),
                          )
                        }
                      >
                        <SelectTrigger className="w-28 h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                        {MEDIOS_PAGO.map((m) => (
                          <SelectItem
                            key={m.key}
                            value={m.key}
                            disabled={m.key === "vale" && !valesActivo}
                          >
                            {m.label}{m.key === "vale" && !valesActivo ? " (activar)" : ""}
                          </SelectItem>
                        ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        className={`flex-1 h-9 text-right font-bold text-sm ${numpadTarget === idx ? "ring-2 ring-primary" : ""}`}
                        value={numpadTarget === idx ? numpadInput : Number(pago.monto ?? 0).toFixed(2)}
                        onFocus={() => { setNumpadTarget(idx); setNumpadInput(String(pago.monto)) }}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0
                          setPagos((ps) => ps.map((p, i) => i === idx ? { ...p, monto: val } : p))
                          setNumpadInput(e.target.value)
                        }}
                        ref={idx === 0 ? montoEfectivoRef : undefined}
                      />
                    </div>
                    {pago.medio === "vale" && (
                      <div className="flex items-center gap-1.5">
                        <Input
                          placeholder="VALE-000001"
                          className="h-8 text-xs font-mono flex-1"
                          value={pago.numeroVale ?? ""}
                          onChange={(e) =>
                            setPagos((ps) =>
                              ps.map((p, i) => (i === idx ? { ...p, numeroVale: e.target.value.toUpperCase() } : p)),
                            )
                          }
                          onBlur={() => void validarVale(idx, pago.numeroVale ?? "")}
                        />
                        {valeInfo[idx] && (
                          <span className="text-[10px] text-[var(--status-success)] shrink-0">
                            ${valeInfo[idx].saldo.toLocaleString("es-AR")}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  className="flex items-center justify-center gap-1 w-full text-xs text-muted-foreground py-1"
                  onClick={() => setNumpadAbierto((v) => !v)}
                >
                  Teclado {numpadAbierto ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
                {numpadAbierto && (
                  <div className="grid grid-cols-3 gap-1">
                    {NUMPAD_KEYS.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => numpadPress(k)}
                        className={posLayout.cobro.numpadKeyClass}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="shrink-0 border-t pt-2 space-y-1.5 bg-background">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Recibe</span>
                  <span className="font-bold">${fmt(totalPagado)}</span>
                </div>
                {vuelto > 0.01 && (
                  <div className="flex justify-between text-xs text-green-600 font-bold">
                    <span>Vuelto</span><span>${fmt(vuelto)}</span>
                  </div>
                )}
                {faltaPagar > 0.01 && (
                  <div className="flex justify-between text-xs text-destructive font-bold">
                    <span>Falta</span><span>${fmt(faltaPagar)}</span>
                  </div>
                )}
                <Button
                  className={posLayout.cobro.confirmButtonClass}
                  disabled={faltaPagar > 0.01 || procesando || !cajaOk || afipBloqueaFiscal}
                  onClick={ejecutarVenta}
                >
                  {procesando ? (
                    <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                  )}
                  {procesando
                    ? "Procesando..."
                    : pagos[0]?.medio === "cuenta_corriente"
                      ? "Confirmar fiado"
                      : "Confirmar cobro"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══ MODAL: Mesas ════════════════════════════════════════ */}
      <Dialog open={modalMesasOpen} onOpenChange={setModalMesasOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UtensilsCrossed className="h-5 w-5" />
              Seleccionar mesa
            </DialogTitle>
            <DialogDescription>
              Elegí la mesa para cargar su comanda al POS
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {mesas.map((mesa) => (
              <button
                key={mesa.id}
                onClick={() => cargarDesdemesa(mesa)}
                className={`border-2 rounded-lg p-3 text-center transition-all ${
                  mesa.estado === "ocupada"
                    ? "border-blue-300 bg-blue-50 dark:bg-blue-950/30"
                    : "border-green-300 bg-green-50 dark:bg-green-950/30"
                }`}
              >
                <p className="font-bold">Mesa {mesa.numero}</p>
                <p className="text-xs text-muted-foreground capitalize">{mesa.estado}</p>
                {mesa.comandas[0] && (
                  <Badge variant="secondary" className="mt-1 text-xs">
                    {mesa.comandas[0].lineas.length} items
                  </Badge>
                )}
              </button>
            ))}
          </div>
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setModalMesasOpen(false)}>
              <ArrowLeft className="h-4 w-4 mr-2" />Volver
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <PosVariantePicker
        grupo={grupoVariante}
        open={variantePickerOpen}
        onOpenChange={setVariantePickerOpen}
        onSelect={seleccionarVariante}
      />

      <PosEnvasesDialog
          open={envasesDialogOpen}
          onOpenChange={setEnvasesDialogOpen}
          clienteId={clienteId}
          clienteNombre={clienteActivo?.nombre}
          authHeaders={authH}
          onMovimiento={verificarCaja}
        />

      <SupervisorPinDialog
        open={supervisorDialog.open}
        descuentoPct={supervisorDialog.descuentoPct}
        maxPct={supervisorDialog.maxPct}
        error={supervisorDialog.error}
        onCancel={() => setSupervisorDialog({ open: false })}
        onConfirm={(pin, motivo) => {
          autorizacionSupervisorRef.current = { pin, motivo }
          setSupervisorDialog({ open: false })
          void ejecutarVenta()
        }}
      />

      <BalanzaNumpad
        producto={balanzaProducto}
        open={balanzaOpen}
        onOpenChange={setBalanzaOpen}
        onConfirm={(result) => {
          agregarProducto(result.producto as any, {
            cantidad: result.cantidad,
            precio: result.precioUnitario,
            descripcion: result.descripcion,
            noMerge: true,
          })
          toast({
            title: "Agregado",
            description: result.descripcion,
            duration: 1500,
          })
        }}
      />
    </div>
  )
}
