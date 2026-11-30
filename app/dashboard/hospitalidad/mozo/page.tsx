"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/hooks/use-toast"
import { ArrowLeft, Plus, Send, UtensilsCrossed, Receipt } from "lucide-react"

/**
 * Tomapedidos mozo — contra productos (esPlato) y mesas REALES de la empresa.
 * Envía a POST /api/hospitalidad con enviarCocina=true → la comanda aparece en el KDS.
 * El toast de éxito solo se muestra si la API devolvió la comanda creada.
 */

interface ProductoCarta {
  id: number
  nombre: string
  precio: number
  categoriaId: number | null
  categoriaNombre: string
  estacion: string
}

interface MesaReal {
  id: number
  numero: number
  estado: string
  salon: { id: number; nombre: string }
  comandas: Array<{ id: number; estado: string }>
}

/** Estado de cocina de la mesa, leído de la comanda abierta (persistida). */
const ESTADO_COCINA: Record<string, { label: string; className: string }> = {
  enviada_cocina: { label: "En cocina", className: "bg-yellow-100 text-yellow-900" },
  en_preparacion: { label: "En prep.", className: "bg-blue-100 text-blue-900" },
  lista: { label: "Lista para llevar", className: "bg-emerald-600 text-white" },
  entregada: { label: "Entregada", className: "bg-slate-200 text-slate-700" },
  abierta: { label: "Abierta", className: "bg-slate-100 text-slate-700" },
}

interface ItemPedido {
  productoId: number
  nombre: string
  precio: number
  cantidad: number
}

const fmt = (n: number) => `$${n.toLocaleString("es-AR")}`

export default function MozoMobilePage() {
  const { toast } = useToast()
  const [productos, setProductos] = useState<ProductoCarta[]>([])
  const [mesas, setMesas] = useState<MesaReal[]>([])
  const [mesaId, setMesaId] = useState<number | null>(null)
  const [categoriaActiva, setCategoriaActiva] = useState<string | null>(null)
  const [pedido, setPedido] = useState<ItemPedido[]>([])
  const [enviando, setEnviando] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  const authHeaders = useCallback((): Record<string, string> => {
    const token = localStorage.getItem("token")
    return token ? { Authorization: `Bearer ${token}` } : {}
  }, [])

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true)
    setErrorCarga(null)
    try {
      const [rCarta, rMesas] = await Promise.all([
        fetch("/api/hospitalidad/carta", { headers: authHeaders(), cache: "no-store" }),
        fetch("/api/hospitalidad", { headers: authHeaders(), cache: "no-store" }),
      ])
      if (!rCarta.ok || !rMesas.ok) throw new Error("No se pudo cargar carta o mesas")
      const carta = (await rCarta.json()) as { productos?: ProductoCarta[] }
      const hosp = (await rMesas.json()) as { mesas?: MesaReal[] }
      const prods = carta.productos ?? []
      setProductos(prods)
      setMesas(hosp.mesas ?? [])
      setCategoriaActiva((prev) => prev ?? prods[0]?.categoriaNombre ?? null)
      setMesaId((prev) => prev ?? hosp.mesas?.[0]?.id ?? null)
    } catch (e) {
      setErrorCarga(e instanceof Error ? e.message : "Error")
    } finally {
      setCargando(false)
    }
  }, [authHeaders])

  useEffect(() => {
    void cargar()
    // Estado de cocina de las mesas (lista para llevar, etc.) cada 10 s.
    const t = setInterval(() => void cargar(true), 10000)
    return () => clearInterval(t)
  }, [cargar])

  const categorias = useMemo(() => Array.from(new Set(productos.map((p) => p.categoriaNombre))), [productos])
  const mesa = mesas.find((m) => m.id === mesaId) ?? null
  const total = pedido.reduce((a, i) => a + i.precio * i.cantidad, 0)
  const totalItems = pedido.reduce((a, i) => a + i.cantidad, 0)

  const agregar = (p: ProductoCarta) =>
    setPedido((prev) => {
      const i = prev.findIndex((x) => x.productoId === p.id)
      if (i >= 0) return prev.map((x, j) => (j === i ? { ...x, cantidad: x.cantidad + 1 } : x))
      return [...prev, { productoId: p.id, nombre: p.nombre, precio: p.precio, cantidad: 1 }]
    })

  const modificar = (productoId: number, delta: number) =>
    setPedido((prev) =>
      prev
        .map((x) => (x.productoId === productoId ? { ...x, cantidad: x.cantidad + delta } : x))
        .filter((x) => x.cantidad > 0),
    )

  const enviar = async () => {
    if (!mesa || pedido.length === 0) return
    setEnviando(true)
    try {
      const res = await fetch("/api/hospitalidad", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          mesaId: mesa.id,
          enviarCocina: true,
          lineas: pedido.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad })),
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; comanda?: { id: number }; error?: string }
      if (res.ok && json.success && json.comanda?.id) {
        toast({ title: "Enviado a cocina/barra", description: `Mesa ${mesa.numero}: ${totalItems} ítems en la comanda #${json.comanda.id}.` })
        setPedido([])
        void cargar()
      } else {
        toast({ variant: "destructive", title: "No se envió", description: json.error ?? `Error ${res.status}` })
      }
    } catch {
      toast({ variant: "destructive", title: "Error de red", description: "No se envió. Verificá la conexión." })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-md space-y-4 bg-background pb-24">
      <div className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b bg-background/95 p-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" className="h-10 w-10">
            <Link href="/dashboard/hospitalidad" aria-label="Volver">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <h1 className="text-base font-bold">Mozo</h1>
        </div>
        {mesa && (
          <Button asChild variant="outline" className="h-11 gap-1.5">
            <Link href="/dashboard/pos" aria-label="Cobrar en POS modo Mesa">
              <Receipt className="h-5 w-5" /> Cobrar (POS · Mesa)
            </Link>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2 px-3" role="listbox" aria-label="Mesas">
        {mesas.map((m) => {
          const cmd = m.comandas?.[0]
          const est = cmd ? ESTADO_COCINA[cmd.estado] : undefined
          const activa = m.id === mesaId
          return (
            <button
              key={m.id}
              role="option"
              aria-selected={activa}
              onClick={() => setMesaId(m.id)}
              className={`flex min-h-[64px] flex-col items-center justify-center rounded-xl border p-1 text-center ${
                activa ? "border-primary ring-2 ring-primary" : m.estado === "ocupada" ? "border-blue-300 bg-blue-50" : "bg-card"
              }`}
            >
              <span className="text-base font-bold">{m.numero}</span>
              {est && <span className={`mt-0.5 rounded px-1 text-[11px] font-semibold leading-tight ${est.className}`}>{est.label}</span>}
            </button>
          )
        })}
      </div>

      {cargando && <p className="px-3 text-sm text-muted-foreground">Cargando carta…</p>}
      {errorCarga && <p className="px-3 text-sm text-red-600">{errorCarga}</p>}
      {!cargando && !errorCarga && productos.length === 0 && (
        <p className="px-3 text-sm text-muted-foreground">No hay productos de carta (esPlato) cargados.</p>
      )}
      {!cargando && !errorCarga && mesas.length === 0 && (
        <p className="px-3 text-sm text-muted-foreground">No hay mesas configuradas.</p>
      )}

      <div className="flex gap-1.5 overflow-x-auto px-3 pb-1">
        {categorias.map((c) => (
          <button
            key={c}
            onClick={() => setCategoriaActiva(c)}
            className={`min-h-[44px] shrink-0 rounded-xl border px-3 text-sm font-semibold ${
              categoriaActiva === c ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 px-3">
        {productos
          .filter((p) => p.categoriaNombre === categoriaActiva)
          .map((p) => (
            <button
              key={p.id}
              onClick={() => agregar(p)}
              className="flex min-h-[56px] items-center justify-between rounded-xl border bg-card p-3.5 text-left active:scale-[0.98]"
            >
              <span className="text-sm font-semibold">{p.nombre}</span>
              <span className="flex items-center gap-2">
                <Badge variant="outline" className="text-[10px] uppercase">{p.estacion}</Badge>
                <span className="text-xs font-bold text-primary">{fmt(p.precio)}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Plus className="h-4 w-4" />
                </span>
              </span>
            </button>
          ))}
      </div>

      {pedido.length > 0 && (
        <Card className="mx-3 border-primary/30 shadow-md">
          <CardHeader className="border-b bg-primary/5 py-2.5">
            <CardTitle className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5">
                <UtensilsCrossed className="h-4 w-4 text-primary" /> Mesa {mesa?.numero}
              </span>
              <Badge variant="secondary" className="text-[10px]">{totalItems} ítems</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-56 space-y-2 overflow-y-auto py-3">
            {pedido.map((i) => (
              <div key={i.productoId} className="flex items-center justify-between text-sm">
                <span className="max-w-[160px] truncate font-medium">{i.nombre}</span>
                <span className="flex items-center gap-2">
                  <button onClick={() => modificar(i.productoId, -1)} aria-label="Quitar uno" className="h-11 w-11 rounded-lg bg-muted text-lg font-bold">-</button>
                  <span className="w-5 text-center font-semibold">{i.cantidad}</span>
                  <button onClick={() => modificar(i.productoId, 1)} aria-label="Sumar uno" className="h-11 w-11 rounded-lg bg-muted text-lg font-bold">+</button>
                  <span className="w-20 text-right font-bold">{fmt(i.precio * i.cantidad)}</span>
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t bg-background/95 p-3 backdrop-blur">
        <Button onClick={enviar} disabled={!mesa || pedido.length === 0 || enviando} size="lg" className="h-12 w-full gap-2 rounded-xl text-base font-bold">
          <Send className="h-5 w-5" />
          <span>{enviando ? "Enviando…" : "Enviar a cocina/barra"}</span>
          {total > 0 && <span className="ml-auto text-sm font-extrabold">{fmt(total)}</span>}
        </Button>
      </div>
    </div>
  )
}
