"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { authFetch } from "@/lib/stores"
import { useToast } from "@/hooks/use-toast"
import { Calculator, ExternalLink } from "lucide-react"
import type { TasacionResultado } from "@/lib/concesionaria/meli-autos-service"

export function TasadorPanel({
  externalPreset,
  onUsarEnIngreso,
}: {
  externalPreset?: {
    marca: string
    modelo: string
    anio: number
    valorInfoAuto?: number
    nonce: number
  } | null
  onUsarEnIngreso?: (preset: {
    marca: string
    modelo: string
    anio: number
    kilometros: number
    precioToma: number
    precioVenta: number
    moneda: "ARS" | "USD"
    valorInfoAuto?: number
  }) => void
}) {
  const { toast } = useToast()
  const [marca, setMarca] = useState("Toyota")
  const [modelo, setModelo] = useState("Hilux")
  const [anio, setAnio] = useState("2021")
  const [kilometros, setKilometros] = useState("75000")
  const [estadoEstetico, setEstadoEstetico] = useState<"excelente" | "bueno" | "regular">("bueno")
  const [valorInfoAuto, setValorInfoAuto] = useState("")
  const [loading, setLoading] = useState(false)
  const [resultado, setResultado] = useState<TasacionResultado | null>(null)

  useEffect(() => {
    if (!externalPreset) return
    setMarca(externalPreset.marca)
    setModelo(externalPreset.modelo)
    setAnio(String(externalPreset.anio))
    if (externalPreset.valorInfoAuto != null) {
      setValorInfoAuto(String(externalPreset.valorInfoAuto))
    }
    void runTasar({
      marca: externalPreset.marca,
      modelo: externalPreset.modelo,
      anio: externalPreset.anio,
      kilometros: Number(kilometros || 0),
      estadoEstetico,
      valorInfoAuto: externalPreset.valorInfoAuto,
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPreset?.nonce])

  async function runTasar(params: {
    marca: string
    modelo: string
    anio: number
    kilometros: number
    estadoEstetico: "excelente" | "bueno" | "regular"
    valorInfoAuto?: number
  }) {
    setLoading(true)
    try {
      const res = await authFetch("/api/concesionaria/tasar", {
        method: "POST",
        body: JSON.stringify({
          marca: params.marca,
          modelo: params.modelo,
          anio: params.anio,
          kilometros: params.kilometros,
          estadoEstetico: params.estadoEstetico,
          valorInfoAutoManual: params.valorInfoAuto,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast({ title: "Error al tasar", description: json.error, variant: "destructive" })
        return
      }
      setResultado(json)
    } finally {
      setLoading(false)
    }
  }

  async function handleTasar(e: React.FormEvent) {
    e.preventDefault()
    await runTasar({
      marca,
      modelo,
      anio: Number(anio),
      kilometros: Number(kilometros || 0),
      estadoEstetico,
      valorInfoAuto: valorInfoAuto ? Number(valorInfoAuto) : undefined,
    })
  }

  const fmtVal = (n: number, cur: string) =>
    cur === "USD"
      ? `USD ${n.toLocaleString("es-AR")}`
      : n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Calculator className="h-4 w-4 text-primary" />
            Tasador Rápido (estilo InfoAuto + Comparables Mercado Libre)
          </CardTitle>
          <CardDescription>
            Consultá precios reales publicados en Mercado Libre Argentina (MLA1744), ajustá por kilómetros y estado, o contrastá contra tu guía InfoAuto.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleTasar} className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
            <div className="space-y-1.5">
              <Label className="text-xs">Marca</Label>
              <Input required value={marca} onChange={(e) => setMarca(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Modelo</Label>
              <Input required value={modelo} onChange={(e) => setModelo(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Año</Label>
              <Input type="number" required value={anio} onChange={(e) => setAnio(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Kilómetros</Label>
              <Input type="number" value={kilometros} onChange={(e) => setKilometros(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Estado</Label>
              <Select value={estadoEstetico} onValueChange={(v) => setEstadoEstetico(v as "excelente" | "bueno" | "regular")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="excelente">Excelente (+3%)</SelectItem>
                  <SelectItem value="bueno">Bueno (base)</SelectItem>
                  <SelectItem value="regular">Alistamiento (-10%)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={loading}>
              {loading ? "Consultando..." : "Tasar unidad"}
            </Button>

            <div className="sm:col-span-3 space-y-1">
              <Label className="text-xs">Valor guía InfoAuto (opcional, para comparar desvío)</Label>
              <Input
                type="number"
                placeholder="Ej. 32000 o 38000000"
                value={valorInfoAuto}
                onChange={(e) => setValorInfoAuto(e.target.value)}
              />
            </div>
          </form>
        </CardContent>
      </Card>

      {resultado && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs text-muted-foreground">Valor de Toma sugerido (83%)</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-amber-600">
                {fmtVal(resultado.precioTomaSugerido, resultado.monedaPrincipal)}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs text-muted-foreground">Valor de Salón sugerido</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-emerald-600">
                {fmtVal(resultado.precioVentaSugerido, resultado.monedaPrincipal)}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs text-muted-foreground">Mediana de Mercado ({resultado.cantidadComparables} avisos)</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold">
                {fmtVal(resultado.medianaMercado, resultado.monedaPrincipal)}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs text-muted-foreground">Rango publicado</CardTitle>
              </CardHeader>
              <CardContent className="text-sm font-semibold pt-1">
                {fmtVal(resultado.minimoMercado, resultado.monedaPrincipal)} —{" "}
                {fmtVal(resultado.maximoMercado, resultado.monedaPrincipal)}
                {resultado.desvioVsInfoAutoPct !== undefined && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Desvío vs InfoAuto: {resultado.desvioVsInfoAutoPct > 0 ? "+" : ""}
                    {resultado.desvioVsInfoAutoPct}%
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {onUsarEnIngreso && resultado.precioVentaSugerido > 0 && (
            <div className="flex justify-end">
              <Button
                variant="outline"
                onClick={() =>
                  onUsarEnIngreso({
                    marca,
                    modelo,
                    anio: Number(anio),
                    kilometros: Number(kilometros || 0),
                    precioToma: resultado.precioTomaSugerido,
                    precioVenta: resultado.precioVentaSugerido,
                    moneda: resultado.monedaPrincipal,
                    valorInfoAuto: valorInfoAuto ? Number(valorInfoAuto) : undefined,
                  })
                }
              >
                Usar esta tasación para ingresar vehículo
              </Button>
            </div>
          )}

          {resultado.comparables.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Comparables activos en Mercado Libre Argentina</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {resultado.comparables.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs"
                  >
                    <span className="font-medium truncate">{c.titulo}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline">{fmtVal(c.precio, c.moneda)}</Badge>
                      {c.permalink && (
                        <a
                          href={c.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline inline-flex items-center gap-1"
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
    </div>
  )
}
