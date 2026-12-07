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
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"

export type VehiculoData = {
  id?: number
  patente: string
  marca: string
  modelo: string
  anio: number | string
  kilometros: number | string
  estado: string
  precioToma: number | string
  precioVenta: number | string
  consignacion: boolean
  observaciones?: string
  ficha?: {
    version?: string
    color?: string
    combustible?: string
    transmision?: string
    puertas?: number | string
    moneda?: "ARS" | "USD"
    precioTomaUsd?: number | string
    precioVentaUsd?: number | string
    valorInfoAuto?: number | string
    fotosText?: string
    compartirRedB2B?: boolean
    precioColega?: number | string
    consignanteNombre?: string
    consignanteTelefono?: string
    comisionPct?: number | string
  }
}

interface VehiculoFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialData?: VehiculoData
  onSave: (data: VehiculoData) => Promise<void>
}

const emptyForm = (): VehiculoData => ({
  patente: "",
  marca: "",
  modelo: "",
  anio: new Date().getFullYear() - 2,
  kilometros: "",
  estado: "salon",
  precioToma: "",
  precioVenta: "",
  consignacion: false,
  observaciones: "",
  ficha: {
    version: "",
    color: "",
    combustible: "Nafta",
    transmision: "Manual",
    puertas: "5",
    moneda: "ARS",
    precioTomaUsd: "",
    precioVentaUsd: "",
    valorInfoAuto: "",
    fotosText: "",
    compartirRedB2B: true,
    precioColega: "",
    consignanteNombre: "",
    consignanteTelefono: "",
    comisionPct: "",
  },
})

export function VehiculoFormDialog({
  open,
  onOpenChange,
  initialData,
  onSave,
}: VehiculoFormDialogProps) {
  const [formData, setFormData] = useState<VehiculoData>(emptyForm)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) {
      if (initialData) {
        setFormData({
          ...emptyForm(),
          ...initialData,
          ficha: {
            ...emptyForm().ficha,
            ...(initialData.ficha ?? {}),
          },
        })
      } else {
        setFormData(emptyForm())
      }
    }
  }, [open, initialData])

  const setFicha = (patch: Partial<NonNullable<VehiculoData["ficha"]>>) =>
    setFormData((prev) => ({
      ...prev,
      ficha: { ...(prev.ficha ?? {}), ...patch },
    }))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      await onSave(formData)
      onOpenChange(false)
    } finally {
      setLoading(false)
    }
  }

  const esUsd = formData.ficha?.moneda === "USD"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initialData ? "Editar Vehículo & Ficha" : "Ingresar Vehículo"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Patente *</Label>
              <Input
                required
                value={formData.patente}
                onChange={(e) => setFormData({ ...formData, patente: e.target.value.toUpperCase() })}
                placeholder="AG123BC"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Estado</Label>
              <Select value={formData.estado} onValueChange={(v) => setFormData({ ...formData, estado: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="preparacion">En Preparación</SelectItem>
                  <SelectItem value="salon">En Salón / Disponible</SelectItem>
                  <SelectItem value="reservado">Reservado</SelectItem>
                  <SelectItem value="vendido">Vendido</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Moneda de publicación</Label>
              <Select
                value={formData.ficha?.moneda || "ARS"}
                onValueChange={(v) => setFicha({ moneda: v === "USD" ? "USD" : "ARS" })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ARS">Pesos (ARS $)</SelectItem>
                  <SelectItem value="USD">Dólares (USD)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Marca *</Label>
              <Input
                required
                value={formData.marca}
                onChange={(e) => setFormData({ ...formData, marca: e.target.value })}
                placeholder="Toyota"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Modelo *</Label>
              <Input
                required
                value={formData.modelo}
                onChange={(e) => setFormData({ ...formData, modelo: e.target.value })}
                placeholder="Hilux"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Versión / Trim</Label>
              <Input
                value={formData.ficha?.version ?? ""}
                onChange={(e) => setFicha({ version: e.target.value })}
                placeholder="SRX 4x4 AT"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <Label>Año *</Label>
              <Input
                type="number"
                required
                value={formData.anio}
                onChange={(e) => setFormData({ ...formData, anio: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Kilómetros</Label>
              <Input
                type="number"
                value={formData.kilometros}
                onChange={(e) => setFormData({ ...formData, kilometros: e.target.value })}
                placeholder="45000"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Combustible</Label>
              <Select
                value={formData.ficha?.combustible || "Nafta"}
                onValueChange={(v) => setFicha({ combustible: v })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Nafta">Nafta</SelectItem>
                  <SelectItem value="Diésel">Diésel</SelectItem>
                  <SelectItem value="Nafta/GNC">Nafta / GNC</SelectItem>
                  <SelectItem value="Híbrido">Híbrido</SelectItem>
                  <SelectItem value="Eléctrico">Eléctrico</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Transmisión</Label>
              <Select
                value={formData.ficha?.transmision || "Manual"}
                onValueChange={(v) => setFicha({ transmision: v })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Manual">Manual</SelectItem>
                  <SelectItem value="Automática">Automática</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <Label>Puertas</Label>
              <Input
                type="number"
                value={formData.ficha?.puertas ?? "5"}
                onChange={(e) => setFicha({ puertas: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Color</Label>
              <Input
                value={formData.ficha?.color ?? ""}
                onChange={(e) => setFicha({ color: e.target.value })}
                placeholder="Blanco Perlado"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Toma / Costo ({esUsd ? "USD" : "ARS"})</Label>
              <Input
                type="number"
                value={esUsd ? (formData.ficha?.precioTomaUsd ?? formData.precioToma) : formData.precioToma}
                onChange={(e) => {
                  const val = e.target.value
                  if (esUsd) {
                    setFormData({ ...formData, precioToma: val })
                    setFicha({ precioTomaUsd: val })
                  } else {
                    setFormData({ ...formData, precioToma: val })
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Precio Venta ({esUsd ? "USD" : "ARS"})</Label>
              <Input
                type="number"
                value={esUsd ? (formData.ficha?.precioVentaUsd ?? formData.precioVenta) : formData.precioVenta}
                onChange={(e) => {
                  const val = e.target.value
                  if (esUsd) {
                    setFormData({ ...formData, precioVenta: val })
                    setFicha({ precioVentaUsd: val })
                  } else {
                    setFormData({ ...formData, precioVenta: val })
                  }
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Referencia InfoAuto (opcional)</Label>
              <Input
                type="number"
                value={formData.ficha?.valorInfoAuto ?? ""}
                onChange={(e) => setFicha({ valorInfoAuto: e.target.value })}
                placeholder="Valor guía oficial"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Precio Colega Red B2B (opcional)</Label>
              <Input
                type="number"
                value={formData.ficha?.precioColega ?? ""}
                onChange={(e) => setFicha({ precioColega: e.target.value })}
                placeholder="Valor neto para otras agencias"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <div className="flex items-center space-x-2">
              <Switch
                checked={formData.consignacion}
                onCheckedChange={(v) => setFormData({ ...formData, consignacion: v })}
              />
              <Label>Venta a consignación</Label>
            </div>
            <div className="flex items-center space-x-2">
              <Switch
                checked={Boolean(formData.ficha?.compartirRedB2B)}
                onCheckedChange={(v) => setFicha({ compartirRedB2B: v })}
              />
              <Label>Compartir en Red B2B de Colegas</Label>
            </div>
          </div>

          {formData.consignacion && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border bg-muted/30 p-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Propietario consignante</Label>
                <Input
                  value={formData.ficha?.consignanteNombre ?? ""}
                  onChange={(e) => setFicha({ consignanteNombre: e.target.value })}
                  placeholder="Nombre y apellido"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Teléfono consignante</Label>
                <Input
                  value={formData.ficha?.consignanteTelefono ?? ""}
                  onChange={(e) => setFicha({ consignanteTelefono: e.target.value })}
                  placeholder="11-..."
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Comisión agencia (%)</Label>
                <Input
                  type="number"
                  value={formData.ficha?.comisionPct ?? ""}
                  onChange={(e) => setFicha({ comisionPct: e.target.value })}
                  placeholder="5"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>URLs de fotos (1 por línea, usadas en MeLi Autos y Vitrina)</Label>
            <Textarea
              rows={2}
              value={formData.ficha?.fotosText ?? ""}
              onChange={(e) => setFicha({ fotosText: e.target.value })}
              placeholder="https://.../frente.jpg&#10;https://.../interior.jpg"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Observaciones</Label>
            <Input
              value={formData.observaciones || ""}
              onChange={(e) => setFormData({ ...formData, observaciones: e.target.value })}
              placeholder="Único dueño, service oficiales, cubiertas nuevas..."
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Guardando..." : "Guardar Vehículo"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
