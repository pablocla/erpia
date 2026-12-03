"use client"

import { useEffect, useMemo, useState, use } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

interface PlatoPublico {
  id: number
  nombre: string
  descripcion: string | null
  precioVenta: number
  categoriaId: number | null
  categoriaNombre: string | null
  categoriaOrden?: number
}

interface MenuPublicoResponse {
  success: boolean
  error?: string
  empresa: { id: number; nombre: string; logoUrl: string | null }
  mesa: { id: number; numero: number; salonNombre: string } | null
  /** Opt-in del local (menu_qr_pedidos). false → carta solo lectura, sin carrito. */
  pedidosHabilitados?: boolean
  platos: PlatoPublico[]
}

interface PageProps {
  params: Promise<{ empresaId: string }>
  searchParams: Promise<{ mesa?: string; salon?: string }>
}

const fmtArs = (n: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n)

export default function MenuPublicoPage({ params, searchParams }: PageProps) {
  const { empresaId } = use(params)
  const sp = use(searchParams)
  const mesaParam = typeof sp.mesa === "string" ? sp.mesa : null
  const salonParam = typeof sp.salon === "string" ? sp.salon : null

  const [data, setData] = useState<MenuPublicoResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [carrito, setCarrito] = useState<Record<number, number>>({})
  const [notas, setNotas] = useState<Record<number, string>>({})
  const [nombre, setNombre] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [envioError, setEnvioError] = useState<string | null>(null)
  const [enviado, setEnviado] = useState<{ comandaId: number; totalItems: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const qs = new URLSearchParams()
        if (mesaParam) qs.set("mesa", mesaParam)
        if (salonParam) qs.set("salon", salonParam)
        const res = await fetch(`/api/public/menu/${empresaId}${qs.size ? `?${qs}` : ""}`)
        const json = (await res.json().catch(() => null)) as MenuPublicoResponse | null
        if (!res.ok || !json?.success) throw new Error(json?.error ?? "Menú no disponible")
        if (!cancelled) setData(json)
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Error al cargar")
          setData(null)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [empresaId, mesaParam, salonParam])

  const platosPorCategoria = useMemo(() => {
    if (!data) return []
    const groups = new Map<string, { orden: number; platos: PlatoPublico[] }>()
    for (const plato of data.platos) {
      const key = plato.categoriaNombre ?? "Otros"
      const g = groups.get(key) ?? { orden: plato.categoriaOrden ?? 999, platos: [] }
      g.platos.push(plato)
      groups.set(key, g)
    }
    return Array.from(groups.entries()).sort(
      ([a, ga], [b, gb]) => ga.orden - gb.orden || a.localeCompare(b, "es"),
    )
  }, [data])

  const precioPorId = useMemo(() => new Map((data?.platos ?? []).map((p) => [p.id, p])), [data])
  const itemsCarrito = Object.entries(carrito)
    .map(([id, cantidad]) => ({ plato: precioPorId.get(Number(id)), cantidad }))
    .filter((i): i is { plato: PlatoPublico; cantidad: number } => Boolean(i.plato) && i.cantidad > 0)
  const totalCarrito = itemsCarrito.reduce((a, i) => a + i.plato.precioVenta * i.cantidad, 0)
  const cantidadCarrito = itemsCarrito.reduce((a, i) => a + i.cantidad, 0)
  const puedePedir = Boolean(data?.pedidosHabilitados && data?.mesa)

  const cambiar = (id: number, delta: number) => {
    setEnviado(null)
    setCarrito((prev) => {
      const next = { ...prev }
      const v = Math.max(0, Math.min(20, (next[id] ?? 0) + delta))
      if (v === 0) delete next[id]
      else next[id] = v
      return next
    })
  }

  const enviarPedido = async () => {
    if (!data?.mesa || itemsCarrito.length === 0) return
    setEnviando(true)
    setEnvioError(null)
    try {
      const res = await fetch(`/api/public/menu/${empresaId}/pedido`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mesa: data.mesa.numero,
          salon: salonParam ? Number(salonParam) : undefined,
          nombre: nombre.trim() || undefined,
          items: itemsCarrito.map((i) => ({
            productoId: i.plato.id,
            cantidad: i.cantidad,
            notas: notas[i.plato.id]?.trim() || undefined,
          })),
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; comandaId?: number; totalItems?: number }
      if (res.ok && json.ok && json.comandaId) {
        setEnviado({ comandaId: json.comandaId, totalItems: json.totalItems ?? cantidadCarrito })
        setCarrito({})
        setNotas({})
      } else {
        setEnvioError(json.error ?? "No se pudo enviar el pedido")
      }
    } catch {
      setEnvioError("Sin conexión. Probá de nuevo.")
    } finally {
      setEnviando(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-4 py-12">
        <div className="mx-auto max-w-lg text-center text-slate-500">Cargando carta…</div>
      </main>
    )
  }

  if (error || !data) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-4 py-12">
        <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-red-50 p-6 text-center text-red-800">
          {error ?? "No se encontró la carta"}
        </div>
      </main>
    )
  }

  return (
    <main className={`min-h-screen bg-[#faf8f5] ${puedePedir ? "pb-40" : "pb-16"}`}>
      <header className="border-b border-amber-100 bg-white px-4 py-6 shadow-sm">
        <div className="mx-auto max-w-lg text-center">
          <h1 className="font-[var(--font-fraunces)] text-3xl font-semibold text-slate-900">
            {data.empresa.nombre}
          </h1>
          <div className="mt-3 flex items-center justify-center gap-2">
            <Badge variant="secondary">Carta digital</Badge>
            {data.mesa && <Badge className="bg-amber-700 text-white">Mesa {data.mesa.numero}</Badge>}
          </div>
        </div>
      </header>

      {enviado && (
        <div className="mx-auto mt-4 max-w-lg px-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-emerald-900" role="status">
            ¡Listo! Tu pedido está en camino — Mesa {data.mesa?.numero} ({enviado.totalItems} ítems, comanda #{enviado.comandaId}).
          </div>
        </div>
      )}

      <div className="mx-auto max-w-lg space-y-8 px-4 pt-6">
        {platosPorCategoria.length === 0 ? (
          <p className="text-center text-slate-500">Todavía no hay platos publicados.</p>
        ) : (
          platosPorCategoria.map(([categoria, grupo]) => (
            <section key={categoria}>
              <h2 className="mb-3 font-[var(--font-fraunces)] text-xl font-semibold text-amber-900">{categoria}</h2>
              <div className="space-y-3">
                {grupo.platos.map((plato) => {
                  const cant = carrito[plato.id] ?? 0
                  return (
                    <Card key={plato.id} className="border-amber-100/80 shadow-sm">
                      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-2">
                        <CardTitle className="text-base font-semibold text-slate-900">{plato.nombre}</CardTitle>
                        <span className="shrink-0 font-semibold text-amber-800">{fmtArs(plato.precioVenta)}</span>
                      </CardHeader>
                      {(plato.descripcion || puedePedir) && (
                        <CardContent className="flex items-end justify-between gap-3 pt-0">
                          <p className="text-sm text-slate-600">{plato.descripcion}</p>
                          {puedePedir && (
                            <div className="flex shrink-0 items-center gap-2">
                              {cant > 0 && (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Quitar ${plato.nombre}`}
                                    onClick={() => cambiar(plato.id, -1)}
                                    className="h-11 w-11 rounded-full border border-amber-300 text-xl font-bold text-amber-900"
                                  >
                                    −
                                  </button>
                                  <span className="w-5 text-center font-semibold">{cant}</span>
                                </>
                              )}
                              <button
                                type="button"
                                aria-label={`Agregar ${plato.nombre}`}
                                onClick={() => cambiar(plato.id, 1)}
                                className="h-11 w-11 rounded-full bg-amber-700 text-xl font-bold text-white"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </CardContent>
                      )}
                      {puedePedir && cant > 0 && (
                        <CardContent className="pt-0">
                          <input
                            value={notas[plato.id] ?? ""}
                            onChange={(e) => setNotas((prev) => ({ ...prev, [plato.id]: e.target.value.slice(0, 200) }))}
                            placeholder="Nota (ej: sin hielo)"
                            aria-label={`Nota para ${plato.nombre}`}
                            className="h-11 w-full rounded-lg border px-3 text-base"
                          />
                        </CardContent>
                      )}
                    </Card>
                  )
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {puedePedir && cantidadCarrito > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 p-3 shadow-lg backdrop-blur">
          <div className="mx-auto max-w-lg space-y-2">
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={40}
              placeholder="Tu nombre (opcional)"
              className="h-11 w-full rounded-lg border px-3 text-base"
            />
            {envioError && <p className="text-sm text-red-700">{envioError}</p>}
            <Button onClick={enviarPedido} disabled={enviando} className="h-12 w-full bg-amber-700 text-base font-bold hover:bg-amber-800">
              {enviando ? "Enviando…" : `Pedir ${cantidadCarrito} ítems · ${fmtArs(totalCarrito)}`}
            </Button>
          </div>
        </div>
      )}

      {data.pedidosHabilitados && !data.mesa && (
        <p className="mx-auto mt-6 max-w-lg px-4 text-center text-xs text-slate-500">
          Para pedir desde la mesa escaneá el QR de tu mesa.
        </p>
      )}

      <footer className="mt-12 text-center text-xs text-slate-400">
        Menú con{" "}
        <a href="https://claver.com.ar/claver/apps/menu-qr" className="underline hover:text-slate-600">
          Claver Menú
        </a>
      </footer>
    </main>
  )
}
