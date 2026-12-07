"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { GitCompare, Table2, Search } from "lucide-react"
import {
  INFOGRID_CATALOGO,
  getInfoGridPorModelo,
} from "@/lib/concesionaria/infoauto-grid"
import type { FichaVehiculoMeta } from "@/lib/concesionaria/concesionaria-service"

interface VehiculoCompareRow {
  id: number
  patente: string
  marca: string
  modelo: string
  anio: number
  kilometros: number
  estado: string
  precioToma: number
  precioVenta: number
  gastosTotal: number
  margenNeto: number
  diasEnStock: number
  ficha: FichaVehiculoMeta
  legajoScore: { completos: number; total: number }
  meli: FichaVehiculoMeta["meli"] | null
}

interface InfoGridComparadorProps {
  vehiculos: VehiculoCompareRow[]
  onCotejarMeli: (preset: {
    marca: string
    modelo: string
    anio: number
    valorInfoAuto: number
  }) => void
}

const fmt = (n: number, cur: string) =>
  cur === "USD"
    ? `USD ${Number(n || 0).toLocaleString("es-AR")}`
    : Number(n || 0).toLocaleString("es-AR", {
        style: "currency",
        currency: "ARS",
        maximumFractionDigits: 0,
      })

export function InfoGridComparador({ vehiculos, onCotejarMeli }: InfoGridComparadorProps) {
  const [selectedModelKey, setSelectedModelKey] = useState("Toyota|Hilux")
  const [compareIds, setCompareIds] = useState<number[]>(() =>
    vehiculos.slice(0, 3).map((v) => v.id),
  )

  const [selMarca, selModelo] = selectedModelKey.split("|")
  const modeloMeta =
    INFOGRID_CATALOGO.find((m) => m.marca === selMarca && m.modelo === selModelo) ??
    INFOGRID_CATALOGO[0]
  const rows = getInfoGridPorModelo(modeloMeta.marca, modeloMeta.modelo)

  const toggleCompare = (id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length >= 4) return [...prev.slice(1), id]
      return [...prev, id]
    })
  }

  const comparados = vehiculos.filter((v) => compareIds.includes(v.id)).slice(0, 4)

  return (
    <div className="space-y-4">
      {/* InfoGrid por modelo/año */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Table2 className="h-4 w-4 text-primary" />
                InfoGrid por Año (2017–2026)
              </CardTitle>
              <CardDescription>
                Grilla orientativa multi-año al estilo revista InfoAuto. Tocá &quot;Cotejar MeLi&quot; para validar contra avisos reales.
              </CardDescription>
            </div>
            <Select value={selectedModelKey} onValueChange={setSelectedModelKey}>
              <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
              <SelectContent>
                {INFOGRID_CATALOGO.map((m) => (
                  <SelectItem key={`${m.marca}|${m.modelo}`} value={`${m.marca}|${m.modelo}`}>
                    {m.marca} {m.modelo} {m.version} ({m.moneda})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 px-3">Año</th>
                  <th className="py-2 px-3 text-right">Guía Ref.</th>
                  <th className="py-2 px-3 text-right">Toma sugerida (83%)</th>
                  <th className="py-2 px-3 text-right">Salón sugerido</th>
                  <th className="py-2 px-3 text-right">Deprec.</th>
                  <th className="py-2 px-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.anio} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-semibold">{r.anio}</td>
                    <td className="py-2 px-3 text-right">{fmt(r.valorReferencia, r.moneda)}</td>
                    <td className="py-2 px-3 text-right font-semibold text-amber-600">
                      {fmt(r.valorTomaSugerido, r.moneda)}
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-emerald-600">
                      {fmt(r.valorSalonSugerido, r.moneda)}
                    </td>
                    <td className="py-2 px-3 text-right text-muted-foreground">
                      {r.depreciacionPct === 0 ? "0 km" : `-${r.depreciacionPct}%`}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs gap-1"
                        onClick={() =>
                          onCotejarMeli({
                            marca: modeloMeta.marca,
                            modelo: modeloMeta.modelo,
                            anio: r.anio,
                            valorInfoAuto: r.valorReferencia,
                          })
                        }
                      >
                        <Search className="h-3 w-3" />
                        Cotejar MeLi
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-muted-foreground pt-1">
            Valores orientativos de mercado. Podés cotejar contra avisos reales de Mercado Libre o conectar tu licencia corporativa de InfoAuto.
          </p>
        </CardContent>
      </Card>

      {/* Comparador hasta 4 vehículos */}
      {vehiculos.length >= 2 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-primary" />
              Comparador de Stock (hasta 4 unidades)
            </CardTitle>
            <CardDescription>
              Seleccioná unidades de tu flota para comparar margen neto, días inmovilizados y estado legal lado a lado.
            </CardDescription>
            <div className="flex flex-wrap gap-1.5 pt-2">
              {vehiculos.map((v) => {
                const active = compareIds.includes(v.id)
                return (
                  <Button
                    key={v.id}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    className="h-7 text-xs"
                    onClick={() => toggleCompare(v.id)}
                  >
                    {v.marca} {v.modelo} ({v.patente})
                  </Button>
                )
              })}
            </div>
          </CardHeader>
          {comparados.length > 0 && (
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 px-3 text-muted-foreground">Métrica</th>
                    {comparados.map((v) => (
                      <th key={v.id} className="py-2 px-3 font-semibold">
                        {v.marca} {v.modelo} ({v.patente})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Año / Km</td>
                    {comparados.map((v) => (
                      <td key={v.id} className="py-2 px-3">
                        {v.anio} · {v.kilometros.toLocaleString("es-AR")} km
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Combustible / Caja</td>
                    {comparados.map((v) => (
                      <td key={v.id} className="py-2 px-3">
                        {v.ficha.combustible} · {v.ficha.transmision}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Precio Venta</td>
                    {comparados.map((v) => (
                      <td key={v.id} className="py-2 px-3 font-semibold">
                        {fmt(
                          v.ficha.moneda === "USD" ? (v.ficha.precioVentaUsd ?? v.precioVenta) : v.precioVenta,
                          v.ficha.moneda,
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Costo (Toma + Gastos)</td>
                    {comparados.map((v) => (
                      <td key={v.id} className="py-2 px-3">
                        {fmt(v.precioToma + v.gastosTotal, "ARS")}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Margen Neto Real</td>
                    {comparados.map((v) => (
                      <td key={v.id} className="py-2 px-3 font-semibold text-emerald-600">
                        {fmt(v.margenNeto, "ARS")}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Días en stock</td>
                    {comparados.map((v) => (
                      <td key={v.id} className="py-2 px-3">
                        {v.diasEnStock} días
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Legajo 08</td>
                    {comparados.map((v) => (
                      <td key={v.id} className="py-2 px-3">
                        <Badge variant="outline">
                          {v.legajoScore.completos}/{v.legajoScore.total}
                        </Badge>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Mercado Libre</td>
                    {comparados.map((v) => (
                      <td key={v.id} className="py-2 px-3">
                        {v.meli?.itemId ? (
                          <Badge variant={v.meli.status === "active" ? "default" : "secondary"}>
                            {v.meli.status}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">Sin publicar</span>
                        )}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  )
}
