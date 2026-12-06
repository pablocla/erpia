"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import Link from "next/link"
import {
  Plus, Trash2, QrCode, Search, Package,
  FileText, Receipt, RefreshCw, Tags, Keyboard, Sparkles, Shield,
} from "lucide-react"
import { FiscalEmissionResult, type FiscalEmissionData } from "@/components/fiscal/fiscal-emission-result"
import { AfipStatusBadge } from "@/components/fiscal/afip-status-badge"
import { PageShell, PageHeader } from "@/components/layout"
import type { PosAfipStatus } from "@/lib/pos/pos-afip-status"
import { authFetch } from "@/lib/stores"
import { useToast } from "@/hooks/use-toast"
import { getTESVentaPorCondicion, getTipoCbteAFIP } from "@/lib/tes/tes-config"
import { useKeyboardShortcuts, erpShortcuts } from "@/hooks/use-keyboard-shortcuts"
import { formatARS } from "@/lib/format/currency"
import { parseApiList } from "@/lib/api/parse-list-response"
import { FiscalEmissionFlow } from "@/components/fiscal/fiscal-emission-flow"
import { FiscalOutputActions } from "@/components/fiscal/fiscal-output-actions"

interface Cliente {
  id: number
  nombre: string
  cuit?: string
  dni?: string
  condicionIva: string
  direccion?: string
  listaPrecioId?: number | null
  esExportacion?: boolean
}

interface Producto {
  id: number
  codigo: string
  nombre: string
  precioVenta: number
  porcentajeIva: number
  stock: number
  unidad: string
}

interface ItemFactura {
  id: string
  descripcion: string
  cantidad: number
  precioUnitario: number
  iva: number
  subtotal: number
  ivaImporte: number
  total: number
  productoId?: number
}

interface Resultado extends FiscalEmissionData {
  facturaId?: number
  cliente: string
  total: number
  tes: string
}

interface PuntoVenta {
  id: number
  numero: number
  nombre: string
  esDefault?: boolean
}

interface Serie {
  id: number
  codigo: string
  tipoCbteAfip: number
  nombreComprobante: string
  puntoVentaId: number
}

export default function VentasPage() {
  const { toast } = useToast()
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [productos, setProductos] = useState<Producto[]>([])
  const [clienteSeleccionado, setClienteSeleccionado] = useState<Cliente | null>(null)
  const [items, setItems] = useState<ItemFactura[]>([])
  const [buscadorCliente, setBuscadorCliente] = useState("")
  const [buscadorProducto, setBuscadorProducto] = useState("")
  const [modalProductos, setModalProductos] = useState(false)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const [puntosVenta, setPuntosVenta] = useState<PuntoVenta[]>([])
  const [series, setSeries] = useState<Serie[]>([])
  const [puntoVentaId, setPuntoVentaId] = useState<string>("")
  const [serieId, setSerieId] = useState<string>("")
  const [mostrarAyuda, setMostrarAyuda] = useState(false)
  const [mostrarQr, setMostrarQr] = useState(false)
  const [afipStatus, setAfipStatus] = useState<PosAfipStatus | null>(null)
  const [reintentando, setReintentando] = useState(false)
  const [productoFocusIdx, setProductoFocusIdx] = useState(0)
  const clienteSearchRef = useRef<HTMLInputElement | null>(null)
  const productoSearchRef = useRef<HTMLInputElement | null>(null)
  const productosListRef = useRef<HTMLDivElement | null>(null)

  const getAuthHeaders = (): Record<string, string> => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null
    return token ? { Authorization: `Bearer ${token}` } : {}
  }

  // TES calculado automáticamente según la condición IVA del cliente
  const tes = clienteSeleccionado
    ? getTESVentaPorCondicion(clienteSeleccionado.condicionIva)
    : null

  useEffect(() => {
    const cargar = async () => {
      try {
        const headers = getAuthHeaders()
        const [resClientes, resProductos, resPuntosVenta, resAfip] = await Promise.all([
          fetch("/api/clientes", { headers }),
          fetch("/api/productos", { headers }),
          fetch("/api/puntos-venta", { headers }),
          fetch("/api/afip/status", { headers }),
        ])

        const dataClientes = await resClientes.json()
        const dataProductos = await resProductos.json()
        const dataPuntosVenta = await resPuntosVenta.json()

        setClientes(parseApiList<Cliente>(dataClientes))
        setProductos(Array.isArray(dataProductos) ? dataProductos : [])
        const puntos = Array.isArray(dataPuntosVenta) ? dataPuntosVenta : []
        setPuntosVenta(puntos)

        const pvDefault = puntos.find((pv: PuntoVenta) => pv.esDefault) ?? puntos[0]
        if (pvDefault) setPuntoVentaId(String(pvDefault.id))

        if (resAfip.ok) {
          const afip = await resAfip.json()
          if (afip?.semaforo === "ok" || afip?.semaforo === "atencion" || afip?.semaforo === "error") {
            setAfipStatus(afip)
          }
        }
      } catch {
        setError("No se pudieron cargar clientes/productos. Revisá sesión o conexión.")
      }
    }

    void cargar()
  }, [])

  useKeyboardShortcuts(erpShortcuts({ onRefresh: () => window.location.reload() }))

  useEffect(() => {
    const cargarSeries = async () => {
      if (!puntoVentaId) {
        setSeries([])
        setSerieId("")
        return
      }

      try {
        const headers = getAuthHeaders()
        const res = await fetch(`/api/series?puntoVentaId=${puntoVentaId}`, { headers })
        const data = await res.json()
        const items = Array.isArray(data) ? data : []
        setSeries(items)
      } catch {
        setSeries([])
      }
    }

    void cargarSeries()
  }, [puntoVentaId])

  const clientesFiltrados = clientes.filter(
    c => !buscadorCliente || c.nombre.toLowerCase().includes(buscadorCliente.toLowerCase()) || (c.cuit || "").includes(buscadorCliente)
  )

  const productosFiltrados = productos.filter(
    p => !buscadorProducto || p.nombre.toLowerCase().includes(buscadorProducto.toLowerCase()) || p.codigo.toLowerCase().includes(buscadorProducto.toLowerCase())
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "F1") {
        event.preventDefault()
        setMostrarAyuda(v => !v)
        return
      }

      if (event.key === "F2") {
        event.preventDefault()
        clienteSearchRef.current?.focus()
        return
      }

      if (event.key === "F3") {
        event.preventDefault()
        agregarItemManual()
        return
      }

      if (event.key === "F4") {
        event.preventDefault()
        setModalProductos(true)
        setProductoFocusIdx(0)
        setTimeout(() => productoSearchRef.current?.focus(), 60)
        return
      }

      if (event.key === "F9") {
        event.preventDefault()
        if (!loading) void emitirFactura()
        return
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
        if (!resultado) return
        event.preventDefault()
        window.print()
        return
      }

      // Arrow keys in product modal
      if (modalProductos) {
        if (event.key === "ArrowDown") {
          event.preventDefault()
          setProductoFocusIdx(i => Math.min(i + 1, productosFiltrados.slice(0, 20).length - 1))
        } else if (event.key === "ArrowUp") {
          event.preventDefault()
          setProductoFocusIdx(i => Math.max(i - 1, 0))
        } else if (event.key === "Enter") {
          const selected = productosFiltrados[productoFocusIdx]
          if (selected) {
            event.preventDefault()
            void agregarProducto(selected)
          }
        }
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [loading, resultado, clienteSeleccionado, items, modalProductos, productoFocusIdx, productosFiltrados])

  // Scroll el item focalizado a la vista cuando cambia con flechas
  useEffect(() => {
    if (!productosListRef.current) return
    const el = productosListRef.current.querySelector(`[data-idx="${productoFocusIdx}"]`)
    el?.scrollIntoView({ block: "nearest" })
  }, [productoFocusIdx])

  useEffect(() => {
    if (!tes || series.length === 0) {
      setSerieId("")
      return
    }

    const tipoCbteTES = getTipoCbteAFIP(tes)
    const match = series.find((s) => s.tipoCbteAfip === tipoCbteTES)
    if (match) {
      setSerieId(String(match.id))
    } else {
      setSerieId(String(series[0].id))
    }
  }, [tes, series])

  const resolverPrecioProducto = async (producto: Producto) => {
    if (!clienteSeleccionado) return producto.precioVenta

    try {
      const params = new URLSearchParams({
        productoId: String(producto.id),
        clienteId: String(clienteSeleccionado.id),
      })
      const res = await fetch(`/api/precios/resolver?${params.toString()}`, {
        headers: getAuthHeaders(),
      })
      const data = await res.json()
      if (res.ok && typeof data.precio === "number") return data.precio
      return producto.precioVenta
    } catch {
      return producto.precioVenta
    }
  }

  const agregarProducto = async (producto: Producto) => {
    const existente = items.findIndex(i => i.productoId === producto.id)
    if (existente >= 0) {
      actualizarCantidad(items[existente].id, items[existente].cantidad + 1)
    } else {
      const precioResuelto = await resolverPrecioProducto(producto)
      const nuevaLinea = calcularLinea({
        id: crypto.randomUUID(),
        descripcion: producto.nombre,
        cantidad: 1,
        precioUnitario: precioResuelto,
        iva: producto.porcentajeIva,
        productoId: producto.id,
      })
      setItems(prev => [...prev, nuevaLinea])
    }
    setModalProductos(false)
    setBuscadorProducto("")
  }

  const calcularLinea = (item: Omit<ItemFactura, "subtotal" | "ivaImporte" | "total">): ItemFactura => {
    const subtotal = item.cantidad * item.precioUnitario
    const ivaImporte = (subtotal * item.iva) / 100
    return { ...item, subtotal, ivaImporte, total: subtotal + ivaImporte }
  }

  const actualizarCantidad = (id: string, cantidad: number) => {
    if (cantidad <= 0) return
    setItems(prev => prev.map(i => i.id === id ? calcularLinea({ ...i, cantidad }) : i))
  }

  const actualizarPrecio = (id: string, precio: number) => {
    setItems(prev => prev.map(i => i.id === id ? calcularLinea({ ...i, precioUnitario: precio }) : i))
  }

  const eliminarItem = (id: string) => setItems(prev => prev.filter(i => i.id !== id))

  const agregarItemManual = () => {
    const nuevaLinea = calcularLinea({
      id: crypto.randomUUID(),
      descripcion: "",
      cantidad: 1,
      precioUnitario: 0,
      iva: tes?.impuestos[0]?.alicuota ?? 21,
    })
    setItems(prev => [...prev, nuevaLinea])
  }

  const totales = {
    subtotal: items.reduce((s, i) => s + i.subtotal, 0),
    iva: items.reduce((s, i) => s + i.ivaImporte, 0),
    total: items.reduce((s, i) => s + i.total, 0),
  }

  const validarDatosAfipCliente = () => {
    if (!clienteSeleccionado) return "Seleccioná un cliente"

    const cuit = (clienteSeleccionado.cuit || "").replace(/\D/g, "")
    const dni = (clienteSeleccionado.dni || "").replace(/\D/g, "")

    if (!clienteSeleccionado.condicionIva) return "Falta condición IVA del cliente"
    if (!cuit && !dni) return "El cliente debe tener CUIT o DNI para AFIP"
    if (cuit && cuit.length !== 11) return "El CUIT del cliente es inválido (11 dígitos)"
    if (!cuit && dni && (dni.length < 7 || dni.length > 8)) return "El DNI del cliente es inválido"
    if (tes && getTipoCbteAFIP(tes) === 1 && cuit.length !== 11) return "Factura A requiere CUIT válido"

    return null
  }

  const emitirFactura = async () => {
    setError("")
    if (!puntoVentaId) { setError("Seleccioná punto de venta"); return }
    if (!serieId) { setError("Seleccioná una serie de comprobante"); return }

    if (!clienteSeleccionado) { setError("Seleccioná un cliente"); return }
    const errorAfip = validarDatosAfipCliente()
    if (errorAfip) { setError(errorAfip); return }
    if (items.length === 0) { setError("Agregá al menos un ítem"); return }
    if (items.some(i => !i.descripcion || i.precioUnitario <= 0)) {
      setError("Todos los ítems deben tener descripción y precio")
      return
    }

    setLoading(true)
    try {
      const puntoVentaSeleccionado = puntosVenta.find((pv) => pv.id === Number(puntoVentaId))
      const serieSeleccionada = series.find((s) => s.id === Number(serieId))
      const tipoCbteFinal = serieSeleccionada?.tipoCbteAfip ?? (tes ? getTipoCbteAFIP(tes) : 6)

      const res = await fetch("/api/afip/emitir-factura", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({
          clienteId: clienteSeleccionado.id,
          puntoVenta: puntoVentaSeleccionado?.numero ?? 1,
          tesCodigo: tes?.codigo,
          tipoCbte: tipoCbteFinal,
          items: items.map(i => ({
            descripcion: i.descripcion,
            cantidad: i.cantidad,
            precioUnitario: i.precioUnitario,
            iva: i.iva,
            productoId: i.productoId,
          })),
          subtotal: totales.subtotal,
          iva: totales.iva,
          total: totales.total,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || "Error al emitir factura")
        return
      }
      const tipoLetra = tes?.codigo.charAt(1) ?? "B"
      if (data.success || data.facturaId) {
        const pendiente = data.pendienteCAE || !data.cae
        setResultado({
          success: !pendiente,
          facturaId: data.facturaId,
          numero: data.numero,
          tipo: tipoLetra,
          cae: data.cae,
          vencimientoCAE: data.vencimientoCAE,
          cliente: clienteSeleccionado.nombre,
          total: totales.total,
          tes: tes?.nombre ?? "",
          qrBase64: data.qrBase64,
          pendienteCae: pendiente,
          esFce: data.esFce,
          esExportacion: data.esExportacion ?? clienteSeleccionado.esExportacion,
          modalidadAuth: data.modalidadAuth,
          error: data.advertencia ?? data.error,
        })
        if (pendiente) {
          toast({ title: "Factura pendiente de CAE", variant: "destructive" })
        } else {
          toast({ title: "Factura emitida", description: `CAE ${data.cae}` })
        }
        setItems([])
        setClienteSeleccionado(null)
        setBuscadorCliente("")
      } else {
        setError(data.error || "Error al emitir factura")
      }
    } catch {
      setError("Error de conexión con el servidor")
    } finally {
      setLoading(false)
    }
  }

  const reintentarCae = async () => {
    setReintentando(true)
    try {
      const res = await authFetch("/api/afip/reintentar-cae", { method: "POST" })
      const json = await res.json()
      if (!res.ok) {
        toast({ variant: "destructive", title: "Error AFIP", description: json.error })
        return
      }
      toast({ title: "Sincronización AFIP", description: json.mensaje })
      const statusRes = await fetch("/api/afip/status", { headers: getAuthHeaders() })
      if (statusRes.ok) setAfipStatus(await statusRes.json())
    } catch {
      toast({ variant: "destructive", title: "Error de conexión" })
    } finally {
      setReintentando(false)
    }
  }

  return (
    <PageShell>
      <PageHeader
        variant="surface"
        title="Facturación"
        description="Comprobantes con CAE, TES automático y validación fiscal"
        badge={
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary">
            <Sparkles className="h-3.5 w-3.5" />
            Emisión electrónica AFIP
          </span>
        }
        statusSlot={afipStatus ? <AfipStatusBadge status={afipStatus} /> : undefined}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => setMostrarAyuda(true)}>
              <Keyboard className="h-4 w-4 mr-2" />
              Atajos
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/configuracion?seccion=afip">
                <Shield className="h-4 w-4 mr-2" />
                AFIP
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/facturas">
                <FileText className="h-4 w-4 mr-2" />
                Historial
              </Link>
            </Button>
          </>
        }
      />
      {/* Banner de Contingencia CAEA ante caídas de AFIP */}
      {afipStatus && (afipStatus.comprobantesSinCae > 0 || afipStatus.semaforo !== "ok" || !afipStatus.certificadosConfigurados) && (
        <div className="flex items-center justify-between p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-200 mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                ⚡ Servidores de ARCA/AFIP con demoras.
              </p>
              <p className="text-xs text-muted-foreground">
                El sistema emite en <strong>Contingencia CAEA Automática</strong>. Tus ventas continúan normalmente sin demoras.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={reintentarCae}
            disabled={reintentando}
            className="border-amber-400 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20 text-xs font-semibold shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${reintentando ? "animate-spin" : ""}`} />
            {reintentando ? "Sincronizando..." : "Sincronizar AFIP"}
          </Button>
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <FiscalEmissionFlow
        compact
        active={
          resultado
            ? {
                pendienteCae: resultado.pendienteCae,
                esFce: resultado.esFce,
                esExportacion: resultado.esExportacion,
                modalidadAuth: resultado.modalidadAuth,
              }
            : undefined
        }
      />

      {resultado && (
        <div className="space-y-3">
          <FiscalEmissionResult
            data={resultado}
            title="Factura emitida"
            onRetry={resultado.pendienteCae ? reintentarCae : undefined}
            retrying={reintentando}
            actions={
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMostrarQr(true)}
                  disabled={!resultado.qrBase64}
                >
                  <QrCode className="h-4 w-4 mr-2" />
                  QR AFIP
                </Button>
                <FiscalOutputActions facturaId={resultado.facturaId} />
                <Button size="sm" onClick={() => setResultado(null)}>
                  Nueva factura
                </Button>
              </>
            }
          />
          <p className="text-sm text-muted-foreground px-1">
            Cliente: <strong>{resultado.cliente}</strong> · Total: <strong>${Number(resultado.total ?? 0).toFixed(2)}</strong>
            {resultado.tes && <> · TES: {resultado.tes}</>}
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna izquierda: cliente + TES */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cliente</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  ref={clienteSearchRef}
                  className="pl-9"
                  placeholder="Buscar cliente... (F2)"
                  value={buscadorCliente}
                  onChange={(e) => setBuscadorCliente(e.target.value)}
                  onFocus={e => e.target.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && clientesFiltrados[0]) {
                      setClienteSeleccionado(clientesFiltrados[0])
                      setBuscadorCliente("")
                    }
                    // Arrow down moves to first result
                    if (e.key === "ArrowDown" && clientesFiltrados[0]) {
                      const first = document.querySelector<HTMLButtonElement>("[data-cliente-item]")
                      first?.focus()
                    }
                  }}
                />
              </div>
              {buscadorCliente && (
                <div className="border rounded-lg divide-y max-h-48 overflow-y-auto">
                  {clientesFiltrados.slice(0, 8).map(c => (
                    <button
                      key={c.id}
                      data-cliente-item
                      className="w-full text-left px-3 py-2 hover:bg-muted text-sm focus:bg-muted outline-none"
                      onClick={() => { setClienteSeleccionado(c); setBuscadorCliente("") }}
                      onKeyDown={e => {
                        if (e.key === "Enter") { setClienteSeleccionado(c); setBuscadorCliente("") }
                        if (e.key === "Escape") clienteSearchRef.current?.focus()
                      }}
                    >
                      <p className="font-medium">{c.nombre}</p>
                      <p className="text-xs text-muted-foreground">{c.condicionIva} {c.cuit ? `— ${c.cuit}` : ""}</p>
                    </button>
                  ))}
                  {clientesFiltrados.length === 0 && (
                    <p className="px-3 py-2 text-sm text-muted-foreground">Sin resultados</p>
                  )}
                </div>
              )}
              {clienteSeleccionado && (
                <div className="p-3 bg-muted rounded-lg space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="font-semibold">{clienteSeleccionado.nombre}</span>
                    <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setClienteSeleccionado(null)}>
                      Cambiar
                    </Button>
                  </div>
                  {clienteSeleccionado.cuit && <p className="text-muted-foreground">CUIT: {clienteSeleccionado.cuit}</p>}
                  <Badge variant="outline">{clienteSeleccionado.condicionIva}</Badge>
                </div>
              )}
            </CardContent>
          </Card>

          {/* TES automático */}
          {tes && (
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="pt-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Tags className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-semibold text-primary">TES aplicado automáticamente</span>
                </div>
                <div className="space-y-1 text-sm">
                  <p className="font-bold">{tes.codigo} — {tes.nombre}</p>
                  <p className="text-muted-foreground text-xs">{tes.descripcion}</p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {tes.requiereCAE && <Badge className="bg-red-100 text-red-800 text-xs">CAE AFIP</Badge>}
                    {tes.afectaStock && <Badge variant="outline" className="text-xs">Descuenta stock</Badge>}
                    {tes.impuestos.map(i => (
                      <Badge key={i.codigo} className="bg-orange-100 text-orange-800 text-xs">{i.nombre}</Badge>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Comprobante fiscal</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Label className="text-xs">Punto de venta</Label>
                <Select value={puntoVentaId || undefined} onValueChange={setPuntoVentaId}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Seleccionar punto de venta" />
                  </SelectTrigger>
                  <SelectContent>
                    {puntosVenta.map((pv) => (
                      <SelectItem key={pv.id} value={String(pv.id)}>
                        {pv.numero.toString().padStart(4, "0")} - {pv.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Serie / Tipo comprobante</Label>
                <Select value={serieId || undefined} onValueChange={setSerieId} disabled={series.length === 0}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Seleccionar serie" />
                  </SelectTrigger>
                  <SelectContent>
                    {series.map((serie) => (
                      <SelectItem key={serie.id} value={String(serie.id)}>
                        {serie.codigo} - {serie.nombreComprobante}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Resumen totales */}
          {items.length > 0 && (
            <Card>
              <CardContent className="pt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal neto</span>
                  <span>${totales.subtotal.toFixed(2)}</span>
                </div>
                {items.some(i => i.iva > 0) && (
                  <div className="flex justify-between text-orange-700">
                    <span>IVA</span>
                    <span>+${totales.iva.toFixed(2)}</span>
                  </div>
                )}
                <Separator />
                <div className="flex justify-between font-bold text-lg">
                  <span>Total</span>
                  <span>${totales.total.toFixed(2)}</span>
                </div>
                <Button
                  className="w-full mt-2"
                  size="lg"
                  onClick={emitirFactura}
                  disabled={loading || !clienteSeleccionado}
                >
                  {loading ? (
                    <><RefreshCw className="h-4 w-4 mr-2 animate-spin" />Emitiendo...</>
                  ) : (
                    <><Receipt className="h-4 w-4 mr-2" />Emitir Factura Electrónica</>
                  )}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Columna derecha: items */}
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base">Ítems ({items.length})</CardTitle>
              <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => setModalProductos(true)}>
                  <Package className="h-4 w-4 mr-2" />
                  Agregar Producto
                </Button>
                <Button variant="ghost" size="sm" className="flex-1 sm:flex-none" onClick={agregarItemManual}>
                  <Plus className="h-4 w-4 mr-2" />
                  Manual
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {items.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Package className="h-12 w-12 mx-auto mb-2 opacity-20" />
                  <p>Agregá productos o escribí los ítems manualmente</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => setModalProductos(true)}>
                    <Package className="h-4 w-4 mr-2" />
                    Buscar Producto
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {items.map(item => (
                    <div key={item.id} className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-start p-3 border rounded-lg hover:bg-muted/30">
                      <div className="flex-1 space-y-2 min-w-0">
                        <Input
                          value={item.descripcion}
                          onChange={e => setItems(prev => prev.map(i => i.id === item.id ? { ...i, descripcion: e.target.value } : i))}
                          placeholder="Descripción del ítem"
                          className="h-8 text-sm"
                        />
                        <div className="grid grid-cols-3 gap-2 sm:flex">
                          <div className="sm:w-24">
                            <Label className="text-xs">Cant.</Label>
                            <Input
                              type="number"
                              className="h-7 text-sm"
                              value={item.cantidad}
                              onChange={e => actualizarCantidad(item.id, Number(e.target.value))}
                              min="1"
                              onFocus={e => e.target.select()}
                            />
                          </div>
                          <div className="sm:w-32">
                            <Label className="text-xs">Precio unit.</Label>
                            <Input
                              type="number"
                              className="h-7 text-sm"
                              value={item.precioUnitario}
                              onChange={e => actualizarPrecio(item.id, Number(e.target.value))}
                              min="0"
                              step="0.01"
                              onFocus={e => e.target.select()}
                            />
                          </div>
                          <div className="sm:w-24">
                            <Label className="text-xs">IVA %</Label>
                            <Select
                              value={item.iva.toString()}
                              onValueChange={v => setItems(prev => prev.map(i => i.id === item.id ? calcularLinea({ ...i, iva: Number(v) }) : i))}
                            >
                              <SelectTrigger className="h-7 text-sm">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="0">0%</SelectItem>
                                <SelectItem value="10.5">10.5%</SelectItem>
                                <SelectItem value="21">21%</SelectItem>
                                <SelectItem value="27">27%</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:block sm:text-right sm:min-w-[80px] gap-2 border-t sm:border-0 pt-2 sm:pt-0">
                        <div>
                          <p className="font-bold text-sm">${item.total.toFixed(2)}</p>
                          {item.ivaImporte > 0 && (
                            <p className="text-xs text-muted-foreground">IVA: ${item.ivaImporte.toFixed(2)}</p>
                          )}
                        </div>
                        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => eliminarItem(item.id)}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal búsqueda de productos */}
      {items.length > 0 && clienteSeleccionado && (
        <div className="lg:hidden fixed inset-x-3 z-40 bottom-[calc(4.5rem+env(safe-area-inset-bottom))]">
          <Button
            className="w-full h-12 text-base"
            onClick={emitirFactura}
            disabled={loading}
          >
            {loading ? (
              <><RefreshCw className="h-4 w-4 mr-2 animate-spin" />Emitiendo...</>
            ) : (
              <><Receipt className="h-4 w-4 mr-2" />Emitir · ${totales.total.toFixed(2)}</>
            )}
          </Button>
        </div>
      )}

      <Dialog open={modalProductos} onOpenChange={v => { setModalProductos(v); if (!v) setProductoFocusIdx(0) }}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Buscar Producto</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground -mt-2">↑↓ para navegar · Enter para seleccionar · Esc para cerrar</p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              ref={productoSearchRef}
              className="pl-9"
              placeholder="Código, nombre o escaneá código de barras..."
              value={buscadorProducto}
              onChange={e => { setBuscadorProducto(e.target.value); setProductoFocusIdx(0) }}
              autoFocus
            />
          </div>
          <div ref={productosListRef} className="max-h-80 overflow-y-auto border rounded-lg divide-y">
            {productosFiltrados.slice(0, 20).map((p, idx) => (
              <button
                key={p.id}
                data-idx={idx}
                className={`w-full text-left px-4 py-3 transition-colors ${idx === productoFocusIdx ? "bg-primary/10 ring-1 ring-inset ring-primary/30" : "hover:bg-muted"}`}
                onClick={() => agregarProducto(p)}
                onMouseEnter={() => setProductoFocusIdx(idx)}
              >
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-medium text-sm">{p.nombre}</p>
                    <p className="text-xs text-muted-foreground font-mono">{p.codigo}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-sm">{formatARS(p.precioVenta)}</p>
                    <p className="text-xs text-muted-foreground">
                      Stock: {p.stock} {p.unidad} · IVA {p.porcentajeIva}%
                    </p>
                  </div>
                </div>
              </button>
            ))}
            {productosFiltrados.length === 0 && (
              <div className="px-4 py-6 text-center text-muted-foreground text-sm">
                Sin productos. Buscá por otro término.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Diálogo de ayuda de atajos de teclado */}
      <Dialog open={mostrarAyuda} onOpenChange={setMostrarAyuda}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Keyboard className="h-5 w-5" />
              Atajos de teclado — Facturación
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            {[
              { key: "F1",      desc: "Mostrar/ocultar esta ayuda" },
              { key: "F2",      desc: "Ir al buscador de clientes" },
              { key: "F3",      desc: "Agregar ítem manual" },
              { key: "F4",      desc: "Abrir buscador de productos" },
              { key: "F9",      desc: "Emitir factura electrónica" },
              { key: "Ctrl+P",  desc: "Imprimir comprobante" },
              { key: "↑ ↓",    desc: "Navegar lista de productos" },
              { key: "Enter",   desc: "Seleccionar producto / confirmar" },
              { key: "Esc",     desc: "Cerrar diálogo activo" },
              { key: "Tab",     desc: "Mover al siguiente campo del ítem" },
              { key: "Del",     desc: "Enfocar campo para editar" },
            ].map(({ key, desc }) => (
              <div key={key} className="flex items-center justify-between gap-4">
                <kbd className="inline-flex h-6 min-w-[2.5rem] items-center justify-center rounded border bg-muted px-2 font-mono text-xs font-semibold text-foreground">
                  {key}
                </kbd>
                <span className="flex-1 text-muted-foreground text-xs">{desc}</span>
              </div>
            ))}
          </div>
          <Button variant="outline" className="w-full mt-2" onClick={() => setMostrarAyuda(false)}>
            Cerrar (Esc)
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={mostrarQr} onOpenChange={setMostrarQr}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle>QR AFIP</DialogTitle>
          </DialogHeader>
          {resultado?.qrBase64 ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={resultado.qrBase64} alt="QR AFIP" className="mx-auto h-48 w-48 rounded border" />
          ) : (
            <p className="text-sm text-muted-foreground text-center py-6">QR no disponible para este comprobante</p>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
