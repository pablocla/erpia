"use client"

import { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
import { Trash2, Plus } from "lucide-react"
import type { FichaVehiculoMeta, LegajoAutomotor } from "@/lib/concesionaria/concesionaria-service"

interface UnidadDetalleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  vehiculo: {
    id: number
    marca: string
    modelo: string
    anio: number
    patente: string
    precioToma: number
    precioVenta: number
    gastosTotal: number
    margenNeto: number
    ficha: FichaVehiculoMeta
    gastos: Array<{
      id: number
      concepto: string
      rubroGasto: string
      monto: number
      fecha: string
    }>
  } | null
  onSaved: () => Promise<void> | void
}

const LEGAJO_ITEMS: Array<{ key: keyof LegajoAutomotor; label: string }> = [
  { key: "tiene08Firmado", label: "Formulario 08 firmado y certificado" },
  { key: "tieneTitulo", label: "Título del automotor (digital o físico)" },
  { key: "tieneCedula", label: "Cédula verde / azul vigente" },
  { key: "tieneInformeDominio", label: "Informe de dominio sin inhibiciones" },
  { key: "tieneVerificacionPolicial", label: "Verificación policial vigente (F.12)" },
  { key: "tieneLibreDeudaMultas", label: "Libre deuda de infracciones / multas" },
  { key: "tieneLibreDeudaPatentes", label: "Libre deuda de patentes" },
  { key: "tieneVtv", label: "VTV / RTO vigente" },
]

export function UnidadDetalleDialog({
  open,
  onOpenChange,
  vehiculo,
  onSaved,
}: UnidadDetalleDialogProps) {
  const { toast } = useToast()
  const [legajo, setLegajo] = useState<LegajoAutomotor | null>(null)
  const [savingLegajo, setSavingLegajo] = useState(false)
  const [concepto, setConcepto] = useState("")
  const [rubroGasto, setRubroGasto] = useState("Mecánica")
  const [montoGasto, setMontoGasto] = useState("")
  const [savingGasto, setSavingGasto] = useState(false)

  useEffect(() => {
    if (open && vehiculo) {
      setLegajo({ ...vehiculo.ficha.legajo })
      setConcepto("")
      setMontoGasto("")
    }
  }, [open, vehiculo])

  if (!vehiculo || !legajo) return null

  const fmt = (n: number) =>
    n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })

  async function guardarLegajo() {
    if (!vehiculo || !legajo) return
    setSavingLegajo(true)
    try {
      const res = await authFetch(`/api/concesionaria/vehiculos/${vehiculo.id}/ficha`, {
        method: "PUT",
        body: JSON.stringify({ legajo }),
      })
      if (!res.ok) throw new Error("Error guardando legajo")
      toast({ title: "Legajo y gestoría actualizados" })
      await onSaved()
    } catch {
      toast({ title: "No se pudo guardar el legajo", variant: "destructive" })
    } finally {
      setSavingLegajo(false)
    }
  }

  async function agregarGasto(e: React.FormEvent) {
    e.preventDefault()
    if (!vehiculo) return
    setSavingGasto(true)
    try {
      const res = await authFetch(`/api/concesionaria/vehiculos/${vehiculo.id}/gastos`, {
        method: "POST",
        body: JSON.stringify({
          concepto,
          rubroGasto,
          monto: Number(montoGasto),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        toast({ title: "Error", description: err.error, variant: "destructive" })
        return
      }
      setConcepto("")
      setMontoGasto("")
      toast({ title: "Gasto imputado a la unidad" })
      await onSaved()
    } finally {
      setSavingGasto(false)
    }
  }

  async function eliminarGasto(gastoId: number) {
    if (!vehiculo) return
    const res = await authFetch(
      `/api/concesionaria/vehiculos/${vehiculo.id}/gastos?gastoId=${gastoId}`,
      { method: "DELETE" },
    )
    if (res.ok) {
      toast({ title: "Gasto eliminado" })
      await onSaved()
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {vehiculo.marca} {vehiculo.modelo} ({vehiculo.patente}) · Legajo & Gastos
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="legajo" className="pt-2">
          <TabsList className="grid grid-cols-2 w-full">
            <TabsTrigger value="legajo">Legajo 08 & Gestoría</TabsTrigger>
            <TabsTrigger value="gastos">
              Gastos alistamiento ({vehiculo.gastos.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="legajo" className="space-y-4 pt-3">
            <div className="space-y-2">
              {LEGAJO_ITEMS.map((item) => {
                const checked = Boolean(legajo[item.key])
                return (
                  <label
                    key={item.key}
                    className="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm cursor-pointer hover:bg-muted/40"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setLegajo({ ...legajo, [item.key]: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-primary"
                    />
                    <span>{item.label}</span>
                  </label>
                )
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="space-y-1.5">
                <Label className="text-xs">Estado transferencia</Label>
                <Select
                  value={legajo.estadoTransferencia}
                  onValueChange={(v) =>
                    setLegajo({ ...legajo, estadoTransferencia: v as LegajoAutomotor["estadoTransferencia"] })
                  }
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pendiente">Pendiente</SelectItem>
                    <SelectItem value="en_gestoria">En gestoría</SelectItem>
                    <SelectItem value="transferido">Transferido</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Gestor asignado</Label>
                <Input
                  value={legajo.gestorAsignado ?? ""}
                  onChange={(e) => setLegajo({ ...legajo, gestorAsignado: e.target.value })}
                  placeholder="Estudio / Gestoría"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Fecha límite trámite</Label>
                <Input
                  type="date"
                  value={legajo.fechaLimiteTransferencia ?? ""}
                  onChange={(e) => setLegajo({ ...legajo, fechaLimiteTransferencia: e.target.value })}
                />
              </div>
            </div>

            <Button onClick={guardarLegajo} disabled={savingLegajo} className="w-full">
              {savingLegajo ? "Guardando..." : "Guardar legajo y gestoría"}
            </Button>
          </TabsContent>

          <TabsContent value="gastos" className="space-y-4 pt-3">
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-3 text-center text-xs">
              <div>
                <p className="text-muted-foreground">Toma + Gastos</p>
                <p className="font-semibold text-sm">{fmt(vehiculo.precioToma + vehiculo.gastosTotal)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Gastos unidad</p>
                <p className="font-semibold text-sm text-amber-600">{fmt(vehiculo.gastosTotal)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Margen neto real</p>
                <p className="font-semibold text-sm text-emerald-600">{fmt(vehiculo.margenNeto)}</p>
              </div>
            </div>

            <form onSubmit={agregarGasto} className="grid grid-cols-1 sm:grid-cols-[1fr_140px_110px_auto] gap-2">
              <Input
                required
                placeholder="Detalle (ej. Service 60k, cubiertas)"
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
              />
              <Select value={rubroGasto} onValueChange={setRubroGasto}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Mecánica">Mecánica</SelectItem>
                  <SelectItem value="Chapa y Pintura">Chapa y Pintura</SelectItem>
                  <SelectItem value="Cubiertas">Cubiertas</SelectItem>
                  <SelectItem value="Estética / Lavado">Estética</SelectItem>
                  <SelectItem value="Gestoría">Gestoría</SelectItem>
                  <SelectItem value="VTV / Verificación">VTV</SelectItem>
                </SelectContent>
              </Select>
              <Input
                required
                type="number"
                placeholder="Monto"
                value={montoGasto}
                onChange={(e) => setMontoGasto(e.target.value)}
              />
              <Button type="submit" disabled={savingGasto} size="sm" className="h-10 gap-1">
                <Plus className="h-4 w-4" />
                Sumar
              </Button>
            </form>

            <div className="space-y-2">
              {vehiculo.gastos.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  Sin gastos cargados en esta unidad.
                </p>
              ) : (
                vehiculo.gastos.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium">{g.concepto}</p>
                      <div className="flex items-center gap-2 text-muted-foreground mt-0.5">
                        <Badge variant="outline" className="text-[10px] h-4">{g.rubroGasto}</Badge>
                        <span>{g.fecha}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{fmt(g.monto)}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive"
                        onClick={() => void eliminarGasto(g.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
