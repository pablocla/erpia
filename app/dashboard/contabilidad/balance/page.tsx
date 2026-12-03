"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Download, Loader2 } from "lucide-react"
import { DateRangePicker } from "@/components/date-range-picker"
import { type DateRange } from "react-day-picker"
import { PageShell, PageHeader } from "@/components/layout"
import { authFetch } from "@/lib/stores"

interface LineaBalance {
  codigo: string
  nombre: string
  saldo: number
}

interface Lado {
  total: number
  detalle: LineaBalance[]
}

interface BalanceGeneral {
  activo: Lado
  pasivo: Lado
  patrimonioNeto: Lado
  resultadoEjercicio: number
  cuadra: boolean
}

function fechaIso(date: Date) {
  const mes = String(date.getMonth() + 1).padStart(2, "0")
  const dia = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${mes}-${dia}`
}

export default function BalancePage() {
  const [balance, setBalance] = useState<BalanceGeneral | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dateRange, setDateRange] = useState<DateRange | undefined>()

  const fechaCorte = fechaIso(dateRange?.to ?? dateRange?.from ?? new Date())

  const cargar = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await authFetch(`/api/contabilidad/balance-general?fechaCorte=${fechaCorte}`)
      const data = await res.json()
      if (!res.ok || !data.success) {
        setBalance(null)
        setError(data.error ?? "No se pudo generar el balance")
        return
      }
      setBalance(data)
    } catch {
      setError("No se pudo generar el balance")
    } finally {
      setLoading(false)
    }
  }, [fechaCorte])

  useEffect(() => { cargar() }, [cargar])

  const fmt = (n: number) =>
    n.toLocaleString("es-AR", { style: "currency", currency: "ARS" })

  const exportarCSV = async () => {
    const res = await authFetch(`/api/contabilidad/exportar-csv?tipo=balance-general&fechaCorte=${fechaCorte}`)
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? "No se pudo exportar el balance")
      return
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `balance-general-${fechaCorte}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const renderSeccion = (titulo: string, lado: Lado | undefined) => (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {!lado || lado.detalle.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">Sin saldo</p>
        ) : (
          lado.detalle.map((l) => (
            <div key={l.codigo} className="flex justify-between gap-3 text-sm border-b pb-1.5 pt-1 border-border last:border-0">
              <span className="text-muted-foreground truncate">{l.codigo} {l.nombre}</span>
              <span className="font-medium tabular-nums shrink-0">{fmt(l.saldo)}</span>
            </div>
          ))
        )}
        <div className="flex justify-between font-semibold text-sm pt-3 mt-2 border-t border-border">
          <span>Total {titulo.toLowerCase()}</span>
          <span className="tabular-nums">{fmt(lado?.total ?? 0)}</span>
        </div>
      </CardContent>
    </Card>
  )

  return (
    <PageShell>
      <PageHeader
        title="Balance general"
        description="Estado de situación patrimonial al corte, armado con los asientos de esta empresa."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/contabilidad/estado-resultados">Estado de resultados</Link>
            </Button>
            <DateRangePicker value={dateRange} onChange={setDateRange} />
            <Button variant="outline" size="sm" className="gap-2" onClick={exportarCSV}>
              <Download className="h-3.5 w-3.5" /> Exportar CSV
            </Button>
          </div>
        }
      />

      <p className="text-sm text-muted-foreground">Corte al {fechaCorte.split("-").reverse().join("/")}.</p>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : balance && (
        <>
          <p className={`text-sm ${balance.cuadra ? "text-muted-foreground" : "text-destructive"}`}>
            {balance.cuadra
              ? "Activo = pasivo + patrimonio neto + resultado del ejercicio."
              : "No cuadra. Revisá cuentas sin tipo en el plan o asientos desbalanceados."}
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Total activo</p>
                <p className="text-2xl font-semibold mt-1 tabular-nums">{fmt(balance.activo.total)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Total pasivo</p>
                <p className="text-2xl font-semibold mt-1 tabular-nums">{fmt(balance.pasivo.total)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Patrimonio neto</p>
                <p className="text-2xl font-semibold mt-1 tabular-nums">{fmt(balance.patrimonioNeto.total)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Resultado del ejercicio</p>
                <p className="text-2xl font-semibold mt-1 tabular-nums">{fmt(balance.resultadoEjercicio)}</p>
              </CardContent>
            </Card>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {renderSeccion("Activo", balance.activo)}
            <div className="space-y-6">
              {renderSeccion("Pasivo", balance.pasivo)}
              {renderSeccion("Patrimonio neto", balance.patrimonioNeto)}
            </div>
          </div>
        </>
      )}
    </PageShell>
  )
}
