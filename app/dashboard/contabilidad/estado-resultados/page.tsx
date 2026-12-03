"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { type DateRange } from "react-day-picker"
import { Download, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DateRangePicker } from "@/components/date-range-picker"
import { PageHeader, PageShell } from "@/components/layout"
import { authFetch } from "@/lib/stores"

interface Linea {
  codigo: string
  nombre: string
  saldo: number
}

interface Lado {
  total: number
  detalle: Linea[]
}

interface EstadoResultados {
  ingresos: Lado
  egresos: Lado
  resultadoNeto: number
}

function fechaIso(date: Date) {
  const mes = String(date.getMonth() + 1).padStart(2, "0")
  const dia = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${mes}-${dia}`
}

export default function EstadoResultadosPage() {
  const [estado, setEstado] = useState<EstadoResultados | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const hoy = new Date()
    return { from: new Date(hoy.getFullYear(), 0, 1), to: hoy }
  })

  const desde = fechaIso(dateRange?.from ?? new Date(new Date().getFullYear(), 0, 1))
  const hasta = fechaIso(dateRange?.to ?? dateRange?.from ?? new Date())

  const cargar = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await authFetch(
        `/api/contabilidad/estado-resultados?fechaDesde=${desde}&fechaHasta=${hasta}`,
      )
      const data = await res.json()
      if (!res.ok || !data.success) {
        setEstado(null)
        setError(data.error ?? "No se pudo generar el estado de resultados")
        return
      }
      setEstado(data)
    } catch {
      setError("No se pudo generar el estado de resultados")
    } finally {
      setLoading(false)
    }
  }, [desde, hasta])

  useEffect(() => { cargar() }, [cargar])

  const fmt = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" })

  const exportarCSV = async () => {
    const res = await authFetch(
      `/api/contabilidad/exportar-csv?tipo=estado-resultados&fechaDesde=${desde}&fechaHasta=${hasta}`,
    )
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? "No se pudo exportar")
      return
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `estado-resultados-${desde}-${hasta}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const renderLado = (titulo: string, lado: Lado | undefined) => (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {!lado || lado.detalle.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">Sin movimientos</p>
        ) : (
          lado.detalle.map((l) => (
            <div key={l.codigo} className="flex justify-between gap-3 text-sm border-b border-border pb-1.5 pt-1 last:border-0">
              <span className="text-muted-foreground truncate">{l.codigo} {l.nombre}</span>
              <span className="tabular-nums shrink-0">{fmt(l.saldo)}</span>
            </div>
          ))
        )}
        <div className="flex justify-between font-semibold text-sm pt-3 mt-2 border-t border-border">
          <span>Total</span>
          <span className="tabular-nums">{fmt(lado?.total ?? 0)}</span>
        </div>
      </CardContent>
    </Card>
  )

  return (
    <PageShell>
      <PageHeader
        title="Estado de resultados"
        description="Ingresos y egresos del período, con el resultado neto de los asientos de esta empresa."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/contabilidad/balance">Balance general</Link>
            </Button>
            <DateRangePicker value={dateRange} onChange={setDateRange} />
            <Button variant="outline" size="sm" className="gap-2" onClick={exportarCSV}>
              <Download className="h-3.5 w-3.5" /> Exportar CSV
            </Button>
          </div>
        }
      />

      {error && <p className="text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : estado && (
        <>
          <Card>
            <CardContent className="p-4 flex items-center justify-between gap-4">
              <p className="text-sm text-muted-foreground">Resultado neto del {desde.split("-").reverse().join("/")} al {hasta.split("-").reverse().join("/")}</p>
              <p className="text-2xl font-semibold tabular-nums">{fmt(estado.resultadoNeto)}</p>
            </CardContent>
          </Card>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {renderLado("Ingresos", estado.ingresos)}
            {renderLado("Egresos", estado.egresos)}
          </div>
        </>
      )}
    </PageShell>
  )
}
