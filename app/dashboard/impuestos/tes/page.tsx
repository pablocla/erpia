"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Tags, Search, ChevronRight, ArrowUpCircle, ArrowDownCircle, Sparkles } from "lucide-react"
import { DataTable, type DataTableColumn } from "@/components/data-table"
import type { TES } from "@/lib/tes/tes-config"
import { useKeyboardShortcuts, erpShortcuts } from "@/hooks/use-keyboard-shortcuts"
import { PageShell, PageHeader, StatusBadge } from "@/components/layout"
import { tesTipoVariant, tesTipoLabel, activoVariant, activoLabel } from "@/lib/ui/status-map"
import { authFetch } from "@/lib/stores"

export default function TESPage() {
  const [tesList, setTesList] = useState<TES[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filtroTipo, setFiltroTipo] = useState("")
  const [tesSeleccionado, setTesSeleccionado] = useState<TES | null>(null)
  const [simSubtotal, setSimSubtotal] = useState("10000")
  const [simResultado, setSimResultado] = useState<Record<string, unknown> | null>(null)

  useEffect(() => {
    authFetch("/api/tes")
      .then((r) => r.json())
      .then((data) => {
        setTesList(Array.isArray(data) ? data : (data.tes ?? []))
        setLoading(false)
      })
  }, [])

  useKeyboardShortcuts(erpShortcuts({
    onRefresh: () => {},
  }))

  const simular = async (tes: TES) => {
    setTesSeleccionado(tes)
    const res = await authFetch("/api/tes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tesCodigo: tes.codigo, subtotalNeto: parseFloat(simSubtotal) }),
    })
    const data = await res.json()
    setSimResultado(data)
  }

  const filtrados = tesList.filter((t) => {
    const matchSearch =
      !search ||
      t.codigo.toLowerCase().includes(search.toLowerCase()) ||
      t.nombre.toLowerCase().includes(search.toLowerCase())
    const matchTipo = !filtroTipo || t.tipo === filtroTipo
    return matchSearch && matchTipo
  })

  const tipos = [...new Set(tesList.map((t) => t.tipo))]

  return (
    <PageShell>
      <PageHeader
        title="TES — Tipos de Entrada / Salida"
        description="Sistema de discriminación inteligente de impuestos por tipo de transacción. Cada TES define cómo se calculan los impuestos, qué cuentas se afectan y si genera movimiento de stock."
        badge={
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary">
            <Sparkles className="h-3.5 w-3.5" />
            <Tags className="h-3.5 w-3.5" />
            Configuración fiscal
          </span>
        }
      />

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Lista de TES */}
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardContent className="pt-4">
              <div className="flex gap-4">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    placeholder="Buscar por código o nombre..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <Select value={filtroTipo || "__todos__"} onValueChange={v => setFiltroTipo(v === "__todos__" ? "" : v)}>
                  <SelectTrigger className="w-44">
                    <SelectValue placeholder="Todos los tipos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__todos__">Todos</SelectItem>
                    {tipos.map((t) => (
                      <SelectItem key={t} value={t} className="capitalize">
                        {t.replace("_", " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{filtrados.length} TES configurados</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable<TES>
                data={filtrados}
                columns={[
                  { key: "codigo", header: "Código", sortable: true, cell: (t) => <span className="font-mono font-bold text-sm">{t.codigo}</span> },
                  { key: "nombre", header: "Nombre", cell: (t) => <span className="font-medium">{t.nombre}</span> },
                  { key: "tipo", header: "Tipo", cell: (t) => <StatusBadge variant={tesTipoVariant(t.tipo)} label={tesTipoLabel(t.tipo)} /> },
                  { key: "operacion", header: "Oper.", cell: (t) => t.operacion === "E" ? <span title="Entrada"><ArrowUpCircle className="h-4 w-4 text-muted-foreground" /></span> : <span title="Salida"><ArrowDownCircle className="h-4 w-4 text-muted-foreground" /></span> },
                  { key: "afectaStock", header: "Stock", cell: (t) => <StatusBadge variant={activoVariant(t.afectaStock)} label={t.afectaStock ? "Sí" : "No"} /> },
                  { key: "requiereCAE", header: "CAE", cell: (t) => t.requiereCAE ? <StatusBadge variant="error" label="AFIP" /> : <span className="text-muted-foreground text-sm">—</span> },
                  { key: "detalle" as any, header: "", cell: () => <ChevronRight className="h-4 w-4 text-muted-foreground" /> },
                ] as DataTableColumn<TES>[]}
                rowKey="codigo"
                searchPlaceholder="Buscar TES..."
                searchKeys={["codigo", "nombre"]}
                exportFilename="tes-config"
                loading={loading}
                emptyMessage="No hay TES configurados"
                onRowClick={(t) => simular(t)}
                defaultPageSize={25}
                compact
              />
            </CardContent>
          </Card>
        </div>

        {/* Panel detalle / simulador */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Simulador de Impuestos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Subtotal neto ($)</Label>
                <Input
                  type="number"
                  value={simSubtotal}
                  onChange={(e) => setSimSubtotal(e.target.value)}
                  min="0"
                />
              </div>
              {tesSeleccionado && (
                <p className="text-xs text-muted-foreground">
                  Hacé click en un TES para simular los impuestos
                </p>
              )}
              {!tesSeleccionado && (
                <p className="text-xs text-muted-foreground">
                  ← Seleccioná un TES de la tabla
                </p>
              )}
            </CardContent>
          </Card>

          {tesSeleccionado && simResultado && (
            <Card className="border-primary/20">
              <CardHeader>
                <CardTitle className="text-sm">
                  {tesSeleccionado.codigo} — {tesSeleccionado.nombre}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs text-muted-foreground">{tesSeleccionado.descripcion}</p>

                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal neto</span>
                    <span>${Number(simResultado.subtotalNeto ?? 0).toFixed(2)}</span>
                  </div>
                  {(simResultado.impuestos as { codigo: string; nombre: string; alicuota: number; monto: number }[]).map((imp) => (
                    <div key={imp.codigo} className="flex justify-between text-orange-700">
                      <span>{imp.nombre} ({imp.alicuota}%)</span>
                      <span>+${Number(imp.monto ?? 0).toFixed(2)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between font-bold border-t pt-2">
                    <span>Total</span>
                    <span>${Number(simResultado.total ?? 0).toFixed(2)}</span>
                  </div>
                </div>

                {/* Cuentas contables */}
                {(tesSeleccionado.cuentaVenta || tesSeleccionado.cuentaCompra) && (
                  <div className="border-t pt-3 space-y-1">
                    <p className="text-xs font-semibold text-muted-foreground">Cuentas afectadas</p>
                    {tesSeleccionado.cuentaVenta && (
                      <p className="text-xs">
                        <span className="font-mono bg-muted px-1 rounded">{tesSeleccionado.cuentaVenta}</span>
                        {" "}Ventas
                      </p>
                    )}
                    {tesSeleccionado.cuentaCompra && (
                      <p className="text-xs">
                        <span className="font-mono bg-muted px-1 rounded">{tesSeleccionado.cuentaCompra}</span>
                        {" "}Compras/CMV
                      </p>
                    )}
                    {tesSeleccionado.cuentaIVADebito && (
                      <p className="text-xs">
                        <span className="font-mono bg-muted px-1 rounded">{tesSeleccionado.cuentaIVADebito}</span>
                        {" "}IVA Débito Fiscal
                      </p>
                    )}
                    {tesSeleccionado.cuentaIVACredito && (
                      <p className="text-xs">
                        <span className="font-mono bg-muted px-1 rounded">{tesSeleccionado.cuentaIVACredito}</span>
                        {" "}IVA Crédito Fiscal
                      </p>
                    )}
                  </div>
                )}

                <div className="border-t pt-3 flex flex-wrap gap-1">
                  {tesSeleccionado.afectaStock && (
                    <Badge variant="outline" className="text-xs">Mueve stock</Badge>
                  )}
                  {tesSeleccionado.afectaCaja && (
                    <Badge variant="outline" className="text-xs">Afecta caja</Badge>
                  )}
                  {tesSeleccionado.requiereCAE && (
                    <StatusBadge variant="error" label="Requiere CAE" />
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </PageShell>
  )
}
