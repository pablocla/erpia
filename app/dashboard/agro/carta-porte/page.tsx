"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Truck, FileText } from "lucide-react"

/**
 * Carta de Porte Electrónica — Agro Fase 0.
 *
 * Antes: handleEmitir simulaba la emisión con un setTimeout y mostraba
 * "CPE emitida/confirmada" sin llamar a AFIP. Ahora la emisión está deshabilitada
 * hasta integrar el web service wscpe: nunca se muestra como emitida una CPE
 * que no existe en AFIP. El formulario queda como ayuda de carga (no se guarda).
 */
export default function CartaPortePage() {
  const [form, setForm] = useState({
    cuitOrigen: "",
    cuitDestino: "",
    renspa: "",
    grano: "Soja",
    toneladas: "",
    patente: "",
    conductor: "",
    localidadOrigen: "",
    localidadDestino: "",
  })

  function set(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Carta de Porte Electrónica (CPE)</h1>
          <p className="text-sm text-muted-foreground">Res. AFIP 5017/21 · Transporte de granos</p>
        </div>
        <Badge variant="outline">Sin emitir · wscpe próximamente</Badge>
      </div>

      <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Truck className="h-4 w-4" /> Datos de transporte</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>CUIT Origen *</Label>
              <Input placeholder="30-12345678-9" value={form.cuitOrigen} onChange={(e) => set("cuitOrigen", e.target.value)} className="font-mono" />
            </div>
            <div>
              <Label>CUIT Destino *</Label>
              <Input placeholder="30-98765432-1" value={form.cuitDestino} onChange={(e) => set("cuitDestino", e.target.value)} className="font-mono" />
            </div>
            <div>
              <Label>RENSPA</Label>
              <Input placeholder="12.345.6.78901/23" value={form.renspa} onChange={(e) => set("renspa", e.target.value)} className="font-mono" />
            </div>
            <div>
              <Label>Grano</Label>
              <Select value={form.grano} onValueChange={(v) => set("grano", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Soja">Soja</SelectItem>
                  <SelectItem value="Maíz">Maíz</SelectItem>
                  <SelectItem value="Trigo">Trigo</SelectItem>
                  <SelectItem value="Girasol">Girasol</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Toneladas brutas *</Label>
              <Input type="number" min="0" step="0.001" value={form.toneladas} onChange={(e) => set("toneladas", e.target.value)} />
            </div>
            <div>
              <Label>Patente camión *</Label>
              <Input placeholder="ABC123" value={form.patente} onChange={(e) => set("patente", e.target.value.toUpperCase())} className="font-mono" />
            </div>
            <div>
              <Label>Conductor</Label>
              <Input value={form.conductor} onChange={(e) => set("conductor", e.target.value)} />
            </div>
            <div>
              <Label>Origen</Label>
              <Input placeholder="Pergamino" value={form.localidadOrigen} onChange={(e) => set("localidadOrigen", e.target.value)} />
            </div>
            <div>
              <Label>Destino</Label>
              <Input placeholder="Rosario" value={form.localidadDestino} onChange={(e) => set("localidadDestino", e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card className="border-dashed">
          <CardContent className="py-4 text-sm text-muted-foreground">
            <p>
              La emisión de la CPE ante AFIP (web service wscpe) todavía no está integrada. Claver no emite ni
              confirma cartas de porte: generala en el sitio de AFIP y cargá su número en el ticket de balanza.
            </p>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-3">
          <Button type="submit" disabled title="Integración con AFIP wscpe próximamente">
            <FileText className="mr-1 h-4 w-4" />
            Emitir CPE · wscpe próximamente
          </Button>
        </div>
      </form>
    </div>
  )
}
