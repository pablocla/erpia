"use client"

import { useState } from "react"
import Link from "next/link"
import {
  ArrowRight,
  Car,
  Download,
  ExternalLink,
  MessageCircle,
  Search,
  Sparkles,
} from "lucide-react"
import { BrandLogo } from "@/components/marketing/brand-logo"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { TasacionResultado } from "@/lib/concesionaria/meli-autos-service"

const MARCAS_RAPIDAS = [
  "Toyota",
  "Volkswagen",
  "Fiat",
  "Ford",
  "Chevrolet",
  "Peugeot",
  "Renault",
]

function formatMoney(n: number, moneda: "ARS" | "USD"): string {
  if (!n) return moneda === "USD" ? "US$ 0" : "$ 0"
  if (moneda === "USD") {
    return `US$ ${Math.round(n).toLocaleString("es-AR")}`
  }
  return `$ ${Math.round(n).toLocaleString("es-AR")}`
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function generarPlaca916Png(params: {
  marca: string
  modelo: string
  anio: string
  kilometros: string
  tasacion: TasacionResultado
}): string {
  const canvas = document.createElement("canvas")
  canvas.width = 1080
  canvas.height = 1920
  const ctx = canvas.getContext("2d")
  if (!ctx) return ""

  // Fondo navy editorial
  const grad = ctx.createLinearGradient(0, 0, 1080, 1920)
  grad.addColorStop(0, "#0b1530")
  grad.addColorStop(0.55, "#112247")
  grad.addColorStop(1, "#091124")
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 1080, 1920)

  // Encabezado
  ctx.fillStyle = "#60a5fa"
  ctx.font = "bold 36px sans-serif"
  ctx.fillText("TASACIÓN DE MERCADO REAL", 90, 180)

  ctx.fillStyle = "#ffffff"
  ctx.font = "bold 76px sans-serif"
  const titulo = `${params.marca.trim()} ${params.modelo.trim()}`.slice(0, 26)
  ctx.fillText(titulo, 90, 290)

  ctx.fillStyle = "#cbd5e1"
  ctx.font = "44px sans-serif"
  const kmLabel = params.kilometros
    ? `${Number(params.kilometros).toLocaleString("es-AR")} km`
    : "Kilometraje estándar"
  ctx.fillText(`Año ${params.anio}  ·  ${kmLabel}`, 90, 365)

  // Tarjeta principal: Precio de toma sugerido
  drawRoundedRect(ctx, 80, 480, 920, 430, 36)
  ctx.fillStyle = "rgba(16, 185, 129, 0.14)"
  ctx.fill()
  ctx.strokeStyle = "#10b981"
  ctx.lineWidth = 4
  ctx.stroke()

  ctx.fillStyle = "#6ee7b7"
  ctx.font = "bold 34px sans-serif"
  ctx.fillText("PRECIO DE TOMA SUGERIDO", 130, 575)

  ctx.fillStyle = "#ffffff"
  ctx.font = "bold 104px sans-serif"
  ctx.fillText(
    formatMoney(params.tasacion.precioTomaSugerido, params.tasacion.monedaPrincipal),
    130,
    720,
  )

  ctx.fillStyle = "#cbd5e1"
  ctx.font = "34px sans-serif"
  ctx.fillText("Margen estimado 17% para salón, preparación y papeles", 130, 825)

  // Tarjeta secundaria: Precio de salón + rango
  drawRoundedRect(ctx, 80, 970, 920, 460, 36)
  ctx.fillStyle = "rgba(255, 255, 255, 0.06)"
  ctx.fill()
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)"
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = "#93c5fd"
  ctx.font = "bold 34px sans-serif"
  ctx.fillText("VALOR ESTIMADO DE VENTA AL PÚBLICO", 130, 1065)

  ctx.fillStyle = "#ffffff"
  ctx.font = "bold 86px sans-serif"
  ctx.fillText(
    formatMoney(params.tasacion.precioVentaSugerido, params.tasacion.monedaPrincipal),
    130,
    1190,
  )

  ctx.fillStyle = "#cbd5e1"
  ctx.font = "34px sans-serif"
  ctx.fillText(
    `Mínimo ML: ${formatMoney(params.tasacion.minimoMercado, params.tasacion.monedaPrincipal)}   ·   Máximo ML: ${formatMoney(params.tasacion.maximoMercado, params.tasacion.monedaPrincipal)}`,
    130,
    1295,
  )
  ctx.fillText(
    `Fuente: ${params.tasacion.cantidadComparables} avisos reales en Mercado Libre Autos`,
    130,
    1365,
  )

  // Pie de marca viral
  drawRoundedRect(ctx, 80, 1580, 920, 200, 30)
  ctx.fillStyle = "#1d4ed8"
  ctx.fill()

  ctx.fillStyle = "#ffffff"
  ctx.font = "bold 46px sans-serif"
  ctx.fillText("Tasado con Claver", 135, 1665)

  ctx.fillStyle = "#dbeafe"
  ctx.font = "34px sans-serif"
  ctx.fillText("Probá gratis el tasador en claver.com.ar/tasar", 135, 1730)

  return canvas.toDataURL("image/png")
}

export default function TasadorPublicoPage() {
  const [marca, setMarca] = useState("")
  const [modelo, setModelo] = useState("")
  const [anio, setAnio] = useState(String(new Date().getFullYear() - 5))
  const [kilometros, setKilometros] = useState("70000")
  const [estadoEstetico, setEstadoEstetico] = useState<"excelente" | "bueno" | "regular">("bueno")
  const [valorInfoAutoManual, setValorInfoAutoManual] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [tasacion, setTasacion] = useState<TasacionResultado | null>(null)

  async function handleTasar(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setLoading(true)
    try {
      const res = await fetch("/api/public/tasar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marca,
          modelo,
          anio: Number(anio),
          kilometros: kilometros ? Number(kilometros) : undefined,
          estadoEstetico,
          valorInfoAutoManual: valorInfoAutoManual ? Number(valorInfoAutoManual) : undefined,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setError(json.error ?? "No se pudo obtener la tasación.")
        return
      }
      setTasacion(json.tasacion)
    } catch {
      setError("Error de conexión al consultar comparables.")
    } finally {
      setLoading(false)
    }
  }

  function handleDescargarPlaca() {
    if (!tasacion) return
    const url = generarPlaca916Png({ marca, modelo, anio, kilometros, tasacion })
    if (!url) return
    const a = document.createElement("a")
    a.href = url
    a.download = `tasacion-${marca}-${modelo}-${anio}-claver.png`
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, "-")
    a.click()
  }

  function handleCompartirWhatsapp() {
    if (!tasacion) return
    const texto = [
      `Tasación ${marca.trim()} ${modelo.trim()} ${anio}:`,
      `• Valor venta mercado: ${formatMoney(tasacion.precioVentaSugerido, tasacion.monedaPrincipal)}`,
      `• Toma sugerida: ${formatMoney(tasacion.precioTomaSugerido, tasacion.monedaPrincipal)}`,
      `• Basado en ${tasacion.cantidadComparables} avisos reales de Mercado Libre.`,
      `Tasado gratis con Claver → https://claver.com.ar/tasar`,
    ].join("\n")
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank")
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <BrandLogo size="sm" theme="light" variant="group-full" />
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/agencia/demo" className="text-xs font-medium text-muted-foreground hover:text-foreground">
              Vidriera demo
            </Link>
            <Button size="sm" asChild>
              <Link href="/login/register?activar=concesionaria">
                Probar ERP Autos
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 space-y-8">
        <div className="space-y-3 text-center max-w-2xl mx-auto">
          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
            <Car className="mr-1.5 h-3.5 w-3.5" />
            Herramienta gratuita para agencias y revendedores
          </Badge>
          <h1 className="font-[var(--font-fraunces)] text-3xl font-bold tracking-tight sm:text-4xl">
            ¿A cuánto lo tomo hoy? Tasá en 20 segundos con avisos reales.
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Consultá precios reales publicados en Mercado Libre Autos, calculá el precio de toma y
            descargá tu placa 9:16 lista para estados de WhatsApp o TikTok.
          </p>
        </div>

        <Card className="border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">Datos del vehículo</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleTasar} className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {MARCAS_RAPIDAS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMarca(m)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      marca.toLowerCase() === m.toLowerCase()
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="marca">Marca *</Label>
                  <Input
                    id="marca"
                    value={marca}
                    onChange={(e) => setMarca(e.target.value)}
                    placeholder="Ej: Volkswagen"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="modelo">Modelo *</Label>
                  <Input
                    id="modelo"
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    placeholder="Ej: Gol Trend"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="anio">Año *</Label>
                  <Input
                    id="anio"
                    type="number"
                    min={1980}
                    max={new Date().getFullYear() + 1}
                    value={anio}
                    onChange={(e) => setAnio(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="kilometros">Kilómetros</Label>
                  <Input
                    id="kilometros"
                    type="number"
                    min={0}
                    value={kilometros}
                    onChange={(e) => setKilometros(e.target.value)}
                    placeholder="Ej: 75000"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Estado general</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {(["excelente", "bueno", "regular"] as const).map((est) => (
                      <button
                        key={est}
                        type="button"
                        onClick={() => setEstadoEstetico(est)}
                        className={`min-h-10 rounded-lg border text-xs font-semibold capitalize transition ${
                          estadoEstetico === est
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        {est}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="infoauto">Referencia InfoAuto manual (opcional)</Label>
                  <Input
                    id="infoauto"
                    type="number"
                    min={0}
                    value={valorInfoAutoManual}
                    onChange={(e) => setValorInfoAutoManual(e.target.value)}
                    placeholder="Si querés comparar desvío vs revista"
                  />
                </div>
              </div>

              {error && <p className="text-sm text-destructive font-medium">{error}</p>}

              <Button type="submit" disabled={loading} className="min-h-12 w-full sm:w-auto px-8 font-semibold">
                <Search className="mr-2 h-4 w-4" />
                {loading ? "Consultando Mercado Libre..." : "Tasar ahora"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {tasacion && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <Card className="border-emerald-500/40 bg-emerald-500/5">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Precio de toma sugerido
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="font-mono text-2xl font-bold tabular-nums">
                    {formatMoney(tasacion.precioTomaSugerido, tasacion.monedaPrincipal)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">Base -17% para gastos y margen</p>
                </CardContent>
              </Card>

              <Card className="border-primary/40 bg-primary/5">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs uppercase tracking-wider text-primary">
                    Precio salón sugerido
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="font-mono text-2xl font-bold tabular-nums">
                    {formatMoney(tasacion.precioVentaSugerido, tasacion.monedaPrincipal)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Ajustado por km y estado ({tasacion.factorAjuste}×)
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground">
                    Mercado Libre ({tasacion.cantidadComparables} avisos)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="font-mono text-lg font-bold tabular-nums">
                    {formatMoney(tasacion.minimoMercado, tasacion.monedaPrincipal)} –{" "}
                    {formatMoney(tasacion.maximoMercado, tasacion.monedaPrincipal)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Mediana real: {formatMoney(tasacion.medianaMercado, tasacion.monedaPrincipal)}
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button onClick={handleDescargarPlaca} className="min-h-11 font-semibold">
                <Download className="mr-2 h-4 w-4" />
                Descargar placa 9:16 ("Tasado con Claver")
              </Button>
              <Button variant="outline" onClick={handleCompartirWhatsapp} className="min-h-11">
                <MessageCircle className="mr-2 h-4 w-4" />
                Mandar por WhatsApp
              </Button>
              <Button variant="secondary" asChild className="min-h-11">
                <Link href="/login/register?activar=concesionaria">
                  <Sparkles className="mr-2 h-4 w-4" />
                  Cargar stock y publicar en ML con Claver
                </Link>
              </Button>
            </div>

            {tasacion.comparables.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Avisos comparables detectados</CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-border">
                  {tasacion.comparables.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                      <span className="truncate">{c.titulo}</span>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMoney(c.precio, c.moneda === "USD" ? "USD" : "ARS")}
                        </span>
                        {c.permalink && (
                          <a
                            href={c.permalink}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary hover:underline inline-flex items-center gap-1 text-xs"
                          >
                            Ver
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
