"use client"

/**
 * G-01 — Alta de unidad en 2 pasos (mobile-first).
 *   Paso 1: tipo (propio / consignación), datos de la unidad, precios y datos del consignante.
 *   Paso 2: motor/chasis, legajo, fotos (cámara o galería) y datos opcionales.
 * Las fotos nuevas se devuelven como File[] a la página, que las sube a
 * /api/concesionaria/vehiculos/[id]/fotos una vez creada la unidad.
 */
import { useEffect, useMemo, useState } from "react"
import { Camera, X } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { MAX_FOTOS_UNIDAD } from "@/lib/concesionaria/fotos-config"
import { LEGAJO_ITEMS } from "@/lib/concesionaria/documentos-legales"
import type { LegajoAutomotor } from "@/lib/concesionaria/concesionaria-service"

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
    motor?: string
    chasis?: string
    moneda?: "ARS" | "USD"
    precioTomaUsd?: number | string
    precioVentaUsd?: number | string
    valorInfoAuto?: number | string
    /** URLs ya guardadas (máx. 10 entre guardadas y nuevas) */
    fotos?: string[]
    compartirRedB2B?: boolean
    precioColega?: number | string
    consignanteNombre?: string
    consignanteTelefono?: string
    consignanteDni?: string
    comisionPct?: number | string
    consignacionPlazoDias?: number | string
    precioMinimo?: number | string
    gastosACargo?: "consignante" | "agencia" | "compartidos" | ""
    legajo?: Partial<LegajoAutomotor>
  }
}

interface VehiculoFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialData?: VehiculoData
  onSave: (data: VehiculoData, nuevasFotos: File[]) => Promise<void>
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
    motor: "",
    chasis: "",
    moneda: "ARS",
    precioTomaUsd: "",
    precioVentaUsd: "",
    valorInfoAuto: "",
    fotos: [],
    compartirRedB2B: true,
    precioColega: "",
    consignanteNombre: "",
    consignanteTelefono: "",
    consignanteDni: "",
    comisionPct: "",
    consignacionPlazoDias: "",
    precioMinimo: "",
    gastosACargo: "",
    legajo: {},
  },
})

export function VehiculoFormDialog({ open, onOpenChange, initialData, onSave }: VehiculoFormDialogProps) {
  const [formData, setFormData] = useState<VehiculoData>(emptyForm)
  const [paso, setPaso] = useState<1 | 2>(1)
  const [nuevasFotos, setNuevasFotos] = useState<File[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (open) {
      setPaso(1)
      setNuevasFotos([])
      setError("")
      if (initialData) {
        setFormData({
          ...emptyForm(),
          ...initialData,
          ficha: { ...emptyForm().ficha, ...(initialData.ficha ?? {}) },
        })
      } else {
        setFormData(emptyForm())
      }
    }
  }, [open, initialData])

  const previews = useMemo(() => nuevasFotos.map((f) => URL.createObjectURL(f)), [nuevasFotos])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  const setFicha = (patch: Partial<NonNullable<VehiculoData["ficha"]>>) =>
    setFormData((prev) => ({ ...prev, ficha: { ...(prev.ficha ?? {}), ...patch } }))

  const esUsd = formData.ficha?.moneda === "USD"
  const fotosGuardadas = formData.ficha?.fotos ?? []
  const totalFotos = fotosGuardadas.length + nuevasFotos.length
  const datosConsignanteObligatorios = formData.consignacion && !initialData

  function agregarFotos(files: FileList | null) {
    if (!files) return
    const libres = MAX_FOTOS_UNIDAD - totalFotos
    const validas = Array.from(files).filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type))
    if (validas.length < files.length) setError("Solo se aceptan fotos JPG, PNG o WebP.")
    else setError("")
    if (validas.length > libres) setError(`Máximo ${MAX_FOTOS_UNIDAD} fotos por unidad.`)
    setNuevasFotos((prev) => [...prev, ...validas.slice(0, Math.max(0, libres))])
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (paso === 1) {
      setError("")
      setPaso(2)
      return
    }
    setLoading(true)
    setError("")
    try {
      await onSave(formData, nuevasFotos)
      onOpenChange(false)
    } catch {
      // la página ya muestra el toast de error; el diálogo queda abierto para corregir
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-[640px] max-h-[92vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>
            {initialData ? "Editar vehículo" : "Ingresar vehículo"}{" "}
            <span className="text-sm font-normal text-muted-foreground">· Paso {paso} de 2</span>
          </DialogTitle>
        </DialogHeader>
        <div className="flex gap-1.5" aria-hidden>
          <div className="h-1.5 flex-1 rounded bg-primary" />
          <div className={`h-1.5 flex-1 rounded ${paso === 2 ? "bg-primary" : "bg-muted"}`} />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {paso === 1 && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={formData.consignacion ? "outline" : "default"}
                  className="h-12"
                  onClick={() => setFormData({ ...formData, consignacion: false })}
                >
                  Unidad propia
                </Button>
                <Button
                  type="button"
                  variant={formData.consignacion ? "default" : "outline"}
                  className="h-12"
                  onClick={() => setFormData({ ...formData, consignacion: true })}
                >
                  Consignación
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Patente *</Label>
                  <Input
                    required
                    className="h-11"
                    autoCapitalize="characters"
                    value={formData.patente}
                    onChange={(e) => setFormData({ ...formData, patente: e.target.value.toUpperCase() })}
                    placeholder="AG123BC"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Moneda de publicación</Label>
                  <Select
                    value={formData.ficha?.moneda || "ARS"}
                    onValueChange={(v) => setFicha({ moneda: v === "USD" ? "USD" : "ARS" })}
                  >
                    <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ARS">Pesos (ARS $)</SelectItem>
                      <SelectItem value="USD">Dólares (USD)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Marca *</Label>
                  <Input
                    required
                    className="h-11"
                    value={formData.marca}
                    onChange={(e) => setFormData({ ...formData, marca: e.target.value })}
                    placeholder="Toyota"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Modelo *</Label>
                  <Input
                    required
                    className="h-11"
                    value={formData.modelo}
                    onChange={(e) => setFormData({ ...formData, modelo: e.target.value })}
                    placeholder="Hilux"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Año *</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    required
                    className="h-11"
                    value={formData.anio}
                    onChange={(e) => setFormData({ ...formData, anio: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Kilómetros</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    className="h-11"
                    value={formData.kilometros}
                    onChange={(e) => setFormData({ ...formData, kilometros: e.target.value })}
                    placeholder="45000"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Toma / costo ({esUsd ? "USD" : "ARS"})</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    className="h-11"
                    value={esUsd ? (formData.ficha?.precioTomaUsd ?? formData.precioToma) : formData.precioToma}
                    onChange={(e) => {
                      const val = e.target.value
                      setFormData({ ...formData, precioToma: val })
                      if (esUsd) setFicha({ precioTomaUsd: val })
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Precio de venta ({esUsd ? "USD" : "ARS"})</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    className="h-11"
                    value={esUsd ? (formData.ficha?.precioVentaUsd ?? formData.precioVenta) : formData.precioVenta}
                    onChange={(e) => {
                      const val = e.target.value
                      setFormData({ ...formData, precioVenta: val })
                      if (esUsd) setFicha({ precioVentaUsd: val })
                    }}
                  />
                </div>
              </div>

              {formData.consignacion && (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs font-medium text-muted-foreground">Datos del consignante (van al contrato)</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Nombre y apellido {datosConsignanteObligatorios && "*"}</Label>
                      <Input
                        className="h-11"
                        required={datosConsignanteObligatorios}
                        value={formData.ficha?.consignanteNombre ?? ""}
                        onChange={(e) => setFicha({ consignanteNombre: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">DNI / CUIT {datosConsignanteObligatorios && "*"}</Label>
                      <Input
                        className="h-11"
                        inputMode="numeric"
                        required={datosConsignanteObligatorios}
                        value={formData.ficha?.consignanteDni ?? ""}
                        onChange={(e) => setFicha({ consignanteDni: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Teléfono (WhatsApp)</Label>
                      <Input
                        className="h-11"
                        type="tel"
                        value={formData.ficha?.consignanteTelefono ?? ""}
                        onChange={(e) => setFicha({ consignanteTelefono: e.target.value })}
                        placeholder="11-..."
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Comisión agencia (%)</Label>
                      <Input
                        className="h-11"
                        type="number"
                        inputMode="decimal"
                        value={formData.ficha?.comisionPct ?? ""}
                        onChange={(e) => setFicha({ comisionPct: e.target.value })}
                        placeholder="5"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Plazo de consignación (días)</Label>
                      <Input
                        className="h-11"
                        type="number"
                        inputMode="numeric"
                        value={formData.ficha?.consignacionPlazoDias ?? ""}
                        onChange={(e) => setFicha({ consignacionPlazoDias: e.target.value })}
                        placeholder="90"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Precio mínimo autorizado ({esUsd ? "USD" : "ARS"})</Label>
                      <Input
                        className="h-11"
                        type="number"
                        inputMode="decimal"
                        value={formData.ficha?.precioMinimo ?? ""}
                        onChange={(e) => setFicha({ precioMinimo: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Gastos de alistamiento / gestoría</Label>
                    <Select
                      value={formData.ficha?.gastosACargo || "sin_definir"}
                      onValueChange={(v) =>
                        setFicha({ gastosACargo: v === "sin_definir" ? "" : (v as "consignante" | "agencia" | "compartidos") })
                      }
                    >
                      <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sin_definir">Sin definir</SelectItem>
                        <SelectItem value="consignante">A cargo del consignante</SelectItem>
                        <SelectItem value="agencia">A cargo de la agencia</SelectItem>
                        <SelectItem value="compartidos">Compartidos</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <details className="rounded-lg border p-3">
                <summary className="cursor-pointer text-sm font-medium">Más datos de la unidad (versión, color, combustible…)</summary>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Versión / trim</Label>
                    <Input className="h-11" value={formData.ficha?.version ?? ""} onChange={(e) => setFicha({ version: e.target.value })} placeholder="SRX 4x4 AT" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Color</Label>
                    <Input className="h-11" value={formData.ficha?.color ?? ""} onChange={(e) => setFicha({ color: e.target.value })} placeholder="Blanco Perlado" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Combustible</Label>
                    <Select value={formData.ficha?.combustible || "Nafta"} onValueChange={(v) => setFicha({ combustible: v })}>
                      <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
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
                    <Select value={formData.ficha?.transmision || "Manual"} onValueChange={(v) => setFicha({ transmision: v })}>
                      <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Manual">Manual</SelectItem>
                        <SelectItem value="Automática">Automática</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Puertas</Label>
                    <Input className="h-11" type="number" inputMode="numeric" value={formData.ficha?.puertas ?? "5"} onChange={(e) => setFicha({ puertas: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Estado</Label>
                    <Select value={formData.estado} onValueChange={(v) => setFormData({ ...formData, estado: v })}>
                      <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="preparacion">En preparación</SelectItem>
                        <SelectItem value="salon">En salón / disponible</SelectItem>
                        <SelectItem value="reservado">Reservado</SelectItem>
                        <SelectItem value="vendido">Vendido</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </details>
            </>
          )}

          {paso === 2 && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>N° de motor</Label>
                  <Input className="h-11" autoCapitalize="characters" value={formData.ficha?.motor ?? ""} onChange={(e) => setFicha({ motor: e.target.value.toUpperCase() })} />
                </div>
                <div className="space-y-1.5">
                  <Label>N° de chasis</Label>
                  <Input className="h-11" autoCapitalize="characters" value={formData.ficha?.chasis ?? ""} onChange={(e) => setFicha({ chasis: e.target.value.toUpperCase() })} />
                </div>
              </div>

              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-sm font-medium">Documentación recibida (legajo)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {LEGAJO_ITEMS.map((item) => (
                    <label key={item.key} className="flex min-h-11 items-center gap-2 text-sm">
                      <Checkbox
                        checked={Boolean(formData.ficha?.legajo?.[item.key as keyof LegajoAutomotor])}
                        onCheckedChange={(v) =>
                          setFicha({ legajo: { ...(formData.ficha?.legajo ?? {}), [item.key]: v === true } })
                        }
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Fotos ({totalFotos}/{MAX_FOTOS_UNIDAD})</Label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {fotosGuardadas.map((url, i) => (
                    <div key={url} className="relative aspect-square overflow-hidden rounded-md border">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        aria-label="Quitar foto"
                        className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white"
                        onClick={() => setFicha({ fotos: fotosGuardadas.filter((u) => u !== url) })}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {previews.map((src, i) => (
                    <div key={src} className="relative aspect-square overflow-hidden rounded-md border border-dashed">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={`Foto nueva ${i + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        aria-label="Quitar foto"
                        className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white"
                        onClick={() => setNuevasFotos((prev) => prev.filter((_, idx) => idx !== i))}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {totalFotos < MAX_FOTOS_UNIDAD && (
                    <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground">
                      <Camera className="h-5 w-5" />
                      Agregar
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          agregarFotos(e.target.files)
                          e.target.value = ""
                        }}
                      />
                    </label>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Desde el celular podés sacar la foto en el momento o elegirla de la galería. Se achican solas antes de subir.
                </p>
              </div>

              <details className="rounded-lg border p-3">
                <summary className="cursor-pointer text-sm font-medium">Otros datos (Red B2B, referencias, observaciones)</summary>
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Referencia InfoAuto</Label>
                      <Input className="h-11" type="number" inputMode="decimal" value={formData.ficha?.valorInfoAuto ?? ""} onChange={(e) => setFicha({ valorInfoAuto: e.target.value })} placeholder="Valor guía oficial" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Precio colega Red B2B</Label>
                      <Input className="h-11" type="number" inputMode="decimal" value={formData.ficha?.precioColega ?? ""} onChange={(e) => setFicha({ precioColega: e.target.value })} placeholder="Valor neto para otras agencias" />
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Switch checked={Boolean(formData.ficha?.compartirRedB2B)} onCheckedChange={(v) => setFicha({ compartirRedB2B: v })} />
                    <Label>Compartir en Red B2B de colegas</Label>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Observaciones</Label>
                    <Input className="h-11" value={formData.observaciones || ""} onChange={(e) => setFormData({ ...formData, observaciones: e.target.value })} placeholder="Único dueño, service oficiales, cubiertas nuevas..." />
                  </div>
                </div>
              </details>
            </>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex gap-2 pt-1">
            {paso === 2 && (
              <Button type="button" variant="outline" className="h-12 flex-1" onClick={() => setPaso(1)} disabled={loading}>
                Atrás
              </Button>
            )}
            <Button type="submit" className="h-12 flex-[2]" disabled={loading}>
              {paso === 1 ? "Siguiente" : loading ? "Guardando..." : "Guardar vehículo"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
