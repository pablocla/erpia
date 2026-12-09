"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, Calculator, MessageCircle, Percent } from "lucide-react"
import { BrandLogo } from "@/components/marketing/brand-logo"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { calcularPrecioVentaAr } from "@/lib/comercial/calculadora-precio"

const fmtArs = (n: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n)

const MP_PRESETS = [
  { label: "MP Inmediato (6,29% + IVA)", value: 6.29 },
  { label: "MP 14 días (3,99% + IVA)", value: 3.99 },
  { label: "MP 35 días (1,99% + IVA)", value: 1.99 },
  { label: "Efectivo / Transferencia (0%)", value: 0 },
]

const IVA_PRESETS = [
  { label: "RI · 21%", value: 21 },
  { label: "RI · 10,5%", value: 10.5 },
  { label: "Monotributo · 0%", value: 0 },
]

export default function CalcularPrecioPage() {
  const [modo, setModo] = useState<"desde_neto" | "desde_precio_final">("desde_neto")
  const [monto, setMonto] = useState("100000")
  const [alicuotaIvaPct, setAlicuotaIvaPct] = useState(21)
  const [comisionMpPct, setComisionMpPct] = useState(6.29)
  const [alicuotaIibbPct, setAlicuotaIibbPct] = useState(3.5)

  const resultado = useMemo(
    () =>
      calcularPrecioVentaAr({
        montoObjetivo: Number(monto) || 0,
        modo,
        alicuotaIvaPct,
        comisionMpPct,
        alicuotaIibbPct,
      }),
    [monto, modo, alicuotaIvaPct, comisionMpPct, alicuotaIibbPct],
  )

  function handleCompartirWhatsapp() {
    const texto = [
      "Cálculo de precio de venta (Claver):",
      `• Precio al público: ${fmtArs(resultado.precioFinalCliente)}`,
      `• IVA (${alicuotaIvaPct}%): -${fmtArs(resultado.montoIva)}`,
      `• Mercado Pago (${comisionMpPct}% + IVA): -${fmtArs(resultado.comisionMp + resultado.ivaComisionMp)}`,
      `• IIBB (${alicuotaIibbPct}%): -${fmtArs(resultado.retencionIibb)}`,
      `• Te queda limpio en mano: ${fmtArs(resultado.netoEnBolsillo)}`,
      "Calculado gratis en https://claver.com.ar/calcular-precio",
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
            <Link href="/tasar" className="text-xs font-medium text-muted-foreground hover:text-foreground">
              Tasador de autos
            </Link>
            <Button size="sm" asChild>
              <Link href="/login/register?activar=pos.core">
                Probar ERP 14 días
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 space-y-8">
        <div className="space-y-3 text-center max-w-2xl mx-auto">
          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
            <Calculator className="mr-1.5 h-3.5 w-3.5" />
            Calculadora comercial gratuita para Argentina
          </Badge>
          <h1 className="font-[var(--font-fraunces)] text-3xl font-bold tracking-tight sm:text-4xl">
            ¿Cuánto cobro para no perder margen con IVA, Mercado Pago e IIBB?
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Calculá al instante el precio final al cliente o cuánto te queda limpio en el bolsillo después de comisiones e impuestos.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle className="text-base">Parámetros de venta</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setModo("desde_neto")}
                  className={`rounded-md py-2 px-3 text-xs font-semibold transition ${
                    modo === "desde_neto"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Quiero que me queden en mano
                </button>
                <button
                  type="button"
                  onClick={() => setModo("desde_precio_final")}
                  className={`rounded-md py-2 px-3 text-xs font-semibold transition ${
                    modo === "desde_precio_final"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Tengo el precio al público
                </button>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="monto">
                  {modo === "desde_neto" ? "Monto neto deseado en bolsillo (ARS)" : "Precio cobrado al público (ARS)"}
                </Label>
                <Input
                  id="monto"
                  type="number"
                  min={0}
                  step="100"
                  value={monto}
                  onChange={(e) => setMonto(e.target.value)}
                  className="font-mono text-lg h-12"
                />
              </div>

              <div className="space-y-2">
                <Label>Comisión cobro (Mercado Pago / medio)</Label>
                <div className="flex flex-wrap gap-1.5">
                  {MP_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setComisionMpPct(p.value)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        comisionMpPct === p.value
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Condición IVA</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {IVA_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setAlicuotaIvaPct(p.value)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                          alicuotaIvaPct === p.value
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="iibb">Ingresos Brutos estimado (%)</Label>
                  <Input
                    id="iibb"
                    type="number"
                    min={0}
                    max={10}
                    step="0.5"
                    value={alicuotaIibbPct}
                    onChange={(e) => setAlicuotaIibbPct(Number(e.target.value) || 0)}
                    className="font-mono"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 border-primary/30 bg-card flex flex-col justify-between">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Percent className="h-4 w-4 text-primary" />
                Resultado instantáneo
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl bg-primary/10 border border-primary/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  Precio sugerido al cliente
                </p>
                <p className="mt-1 font-mono text-3xl font-bold tabular-nums">
                  {fmtArs(resultado.precioFinalCliente)}
                </p>
              </div>

              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Te queda limpio en mano
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
                  {fmtArs(resultado.netoEnBolsillo)}
                </p>
              </div>

              <div className="space-y-1.5 text-xs border-t pt-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">IVA débito ({alicuotaIvaPct}%):</span>
                  <span className="font-mono font-semibold">-{fmtArs(resultado.montoIva)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Comisión MP ({comisionMpPct}% + IVA):</span>
                  <span className="font-mono font-semibold">
                    -{fmtArs(resultado.comisionMp + resultado.ivaComisionMp)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">IIBB ({alicuotaIibbPct}%):</span>
                  <span className="font-mono font-semibold">-{fmtArs(resultado.retencionIibb)}</span>
                </div>
                <div className="flex justify-between border-t pt-1.5 font-semibold">
                  <span>Carga total sobre venta:</span>
                  <span className="font-mono">{resultado.costoTotalPct}%</span>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <Button onClick={handleCompartirWhatsapp} variant="outline" className="w-full min-h-11">
                  <MessageCircle className="mr-2 h-4 w-4" />
                  Mandar resumen por WhatsApp
                </Button>
                <Button asChild className="w-full min-h-11 font-semibold">
                  <Link href="/login/register?activar=pos.core">
                    Automatizar precios y caja con Claver →
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  )
}
