"use client"

import { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { authFetch } from "@/lib/stores"
import { useToast } from "@/hooks/use-toast"

interface VehiculoObjetivo {
  id: number
  marca: string
  modelo: string
  anio: number
  patente: string
  precioVenta: number
  ficha?: { moneda?: "ARS" | "USD"; precioVentaUsd?: number }
}

interface OperacionVentaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  vehiculo: VehiculoObjetivo | null
  onSaved: () => Promise<void> | void
}

export function OperacionVentaDialog({
  open,
  onOpenChange,
  vehiculo,
  onSaved,
}: OperacionVentaDialogProps) {
  const { toast } = useToast()
  const [tipo, setTipo] = useState<"venta" | "reserva">("venta")
  const [moneda, setMoneda] = useState<"ARS" | "USD">("ARS")
  const [compradorNombre, setCompradorNombre] = useState("")
  const [compradorDni, setCompradorDni] = useState("")
  const [compradorTelefono, setCompradorTelefono] = useState("")
  const [precioCierre, setPrecioCierre] = useState("")
  const [senaMonto, setSenaMonto] = useState("")
  const [efectivoUsd, setEfectivoUsd] = useState("")
  const [efectivoArs, setEfectivoArs] = useState("")
  const [transferenciaArs, setTransferenciaArs] = useState("")
  const [chequesArs, setChequesArs] = useState("")
  const [financiadoArs, setFinanciadoArs] = useState("")
  const [cuotasCantidad, setCuotasCantidad] = useState("")
  const [vendedorNombre, setVendedorNombre] = useState("")
  const [comisionPct, setComisionPct] = useState("2")
  const [conPermuta, setConPermuta] = useState(false)
  const [permutaPatente, setPermutaPatente] = useState("")
  const [permutaMarca, setPermutaMarca] = useState("")
  const [permutaModelo, setPermutaModelo] = useState("")
  const [permutaAnio, setPermutaAnio] = useState("2018")
  const [permutaKm, setPermutaKm] = useState("")
  const [permutaValorToma, setPermutaValorToma] = useState("")
  const [notas, setNotas] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open && vehiculo) {
      const m = vehiculo.ficha?.moneda === "USD" ? "USD" : "ARS"
      setMoneda(m)
      setPrecioCierre(
        String(m === "USD" ? (vehiculo.ficha?.precioVentaUsd ?? vehiculo.precioVenta ?? 0) : (vehiculo.precioVenta ?? 0)),
      )
      setTipo("venta")
      setCompradorNombre("")
      setCompradorDni("")
      setCompradorTelefono("")
      setSenaMonto("")
      setEfectivoUsd("")
      setEfectivoArs("")
      setTransferenciaArs("")
      setChequesArs("")
      setFinanciadoArs("")
      setCuotasCantidad("")
      setConPermuta(false)
      setPermutaPatente("")
      setPermutaMarca("")
      setPermutaModelo("")
      setPermutaValorToma("")
      setNotas("")
    }
  }, [open, vehiculo])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!vehiculo) return
    setSaving(true)
    try {
      const res = await authFetch("/api/concesionaria/operaciones", {
        method: "POST",
        body: JSON.stringify({
          vehiculoId: vehiculo.id,
          tipo,
          compradorNombre,
          compradorDni: compradorDni || undefined,
          compradorTelefono: compradorTelefono || undefined,
          moneda,
          precioCierre: Number(precioCierre),
          senaMonto: Number(senaMonto || 0),
          efectivoUsd: Number(efectivoUsd || 0),
          efectivoArs: Number(efectivoArs || 0),
          transferenciaArs: Number(transferenciaArs || 0),
          chequesArs: Number(chequesArs || 0),
          financiadoArs: Number(financiadoArs || 0),
          cuotasCantidad: Number(cuotasCantidad || 0),
          vendedorNombre: vendedorNombre || undefined,
          comisionVendedorPct: Number(comisionPct || 0),
          notas: notas || undefined,
          permuta:
            tipo === "venta" && conPermuta && permutaPatente
              ? {
                  patente: permutaPatente,
                  marca: permutaMarca,
                  modelo: permutaModelo,
                  anio: Number(permutaAnio),
                  kilometros: Number(permutaKm || 0),
                  valorToma: Number(permutaValorToma || 0),
                }
              : undefined,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast({
          title: "No se pudo registrar la operación",
          description: json.error || "Revisá los campos.",
          variant: "destructive",
        })
        return
      }
      toast({
        title: tipo === "venta" ? "Venta cerrada" : "Reserva registrada",
        description:
          json.permuta && !json.permuta.permutaExistente
            ? `El usado ${json.permuta.patente} ingresó automáticamente en Preparación.`
            : "Unidad actualizada en la flota.",
      })
      onOpenChange(false)
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {vehiculo
              ? `Operación · ${vehiculo.marca} ${vehiculo.modelo} (${vehiculo.patente})`
              : "Operación"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={tipo} onValueChange={(v) => setTipo(v as "venta" | "reserva")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="venta">Venta cerrada</SelectItem>
                  <SelectItem value="reserva">Seña / Reserva</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Moneda</Label>
              <Select value={moneda} onValueChange={(v) => setMoneda(v as "ARS" | "USD")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ARS">ARS ($)</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Precio de cierre *</Label>
              <Input
                type="number"
                required
                value={precioCierre}
                onChange={(e) => setPrecioCierre(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Comprador *</Label>
              <Input
                required
                value={compradorNombre}
                onChange={(e) => setCompradorNombre(e.target.value)}
                placeholder="Juan Pérez"
              />
            </div>
            <div className="space-y-1.5">
              <Label>DNI / CUIT</Label>
              <Input
                value={compradorDni}
                onChange={(e) => setCompradorDni(e.target.value)}
                placeholder="34.123.456"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Teléfono</Label>
              <Input
                value={compradorTelefono}
                onChange={(e) => setCompradorTelefono(e.target.value)}
                placeholder="11-5555-1234"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg border bg-muted/20 p-3">
            <div className="space-y-1">
              <Label className="text-xs">Seña</Label>
              <Input type="number" value={senaMonto} onChange={(e) => setSenaMonto(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Efectivo USD</Label>
              <Input type="number" value={efectivoUsd} onChange={(e) => setEfectivoUsd(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Efectivo ARS</Label>
              <Input type="number" value={efectivoArs} onChange={(e) => setEfectivoArs(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Transferencia</Label>
              <Input type="number" value={transferenciaArs} onChange={(e) => setTransferenciaArs(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Cheques</Label>
              <Input type="number" value={chequesArs} onChange={(e) => setChequesArs(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Financiado / Cuotas</Label>
              <div className="flex gap-1.5">
                <Input
                  type="number"
                  placeholder="$"
                  value={financiadoArs}
                  onChange={(e) => setFinanciadoArs(e.target.value)}
                />
                <Input
                  type="number"
                  placeholder="ctas"
                  className="w-16"
                  value={cuotasCantidad}
                  onChange={(e) => setCuotasCantidad(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Vendedor asignado</Label>
              <Input
                value={vendedorNombre}
                onChange={(e) => setVendedorNombre(e.target.value)}
                placeholder="Nombre del vendedor"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Comisión vendedor (%)</Label>
              <Input
                type="number"
                step="0.5"
                value={comisionPct}
                onChange={(e) => setComisionPct(e.target.value)}
              />
            </div>
          </div>

          {tipo === "venta" && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Tomar usado en permuta</p>
                  <p className="text-xs text-muted-foreground">
                    Ingresa automáticamente al stock en preparación al cerrar la venta.
                  </p>
                </div>
                <Switch checked={conPermuta} onCheckedChange={setConPermuta} />
              </div>

              {conPermuta && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                  <Input
                    required
                    placeholder="Patente *"
                    value={permutaPatente}
                    onChange={(e) => setPermutaPatente(e.target.value.toUpperCase())}
                  />
                  <Input
                    required
                    placeholder="Marca *"
                    value={permutaMarca}
                    onChange={(e) => setPermutaMarca(e.target.value)}
                  />
                  <Input
                    required
                    placeholder="Modelo *"
                    value={permutaModelo}
                    onChange={(e) => setPermutaModelo(e.target.value)}
                  />
                  <Input
                    type="number"
                    required
                    placeholder="Año *"
                    value={permutaAnio}
                    onChange={(e) => setPermutaAnio(e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder="Km"
                    value={permutaKm}
                    onChange={(e) => setPermutaKm(e.target.value)}
                  />
                  <Input
                    type="number"
                    required
                    placeholder="Valor toma *"
                    value={permutaValorToma}
                    onChange={(e) => setPermutaValorToma(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Notas del boleto</Label>
            <Input
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Entrega inmediata, gastos de transferencia a cargo del comprador..."
            />
          </div>

          <Button type="submit" className="w-full" disabled={saving}>
            {saving
              ? "Registrando..."
              : tipo === "venta"
                ? "Confirmar venta cerrada"
                : "Registrar reserva"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
