"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Car, MapPin, MessageCircle, Phone, Send } from "lucide-react"

interface PublicAgenciaData {
  empresa: { id: number; nombre: string; telefono?: string | null; direccion?: string | null }
  vehiculos: Array<{
    id: number
    marca: string
    modelo: string
    version: string | null
    anio: number
    kilometros: number
    color: string | null
    combustible: string
    transmision: string
    puertas: number | string
    moneda: "ARS" | "USD"
    precioVenta: number
    fotos: string[]
    observaciones: string | null
  }>
}

export default function AgenciaVitrinaPublicaPage() {
  const params = useParams<{ empresaId: string }>()
  const [data, setData] = useState<PublicAgenciaData | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [leadVehiculoId, setLeadVehiculoId] = useState<number | null>(null)
  const [leadNombre, setLeadNombre] = useState("")
  const [leadTel, setLeadTel] = useState("")
  const [leadNotas, setLeadNotas] = useState("")
  const [sending, setSending] = useState(false)
  const [sentOk, setSentOk] = useState(false)

  useEffect(() => {
    fetch(`/api/public/agencia/${params.empresaId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setData(json))
      .finally(() => setLoading(false))
  }, [params.empresaId])

  async function enviarConsulta(e: React.FormEvent) {
    e.preventDefault()
    setSending(true)
    try {
      const res = await fetch(`/api/public/agencia/${params.empresaId}/consulta`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehiculoId: leadVehiculoId,
          nombre: leadNombre,
          telefono: leadTel,
          notas: leadNotas,
        }),
      })
      if (res.ok) {
        setSentOk(true)
        setLeadNombre("")
        setLeadTel("")
        setLeadNotas("")
      }
    } finally {
      setSending(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-sm text-muted-foreground">
        Cargando unidades disponibles...
      </div>
    )
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-sm text-muted-foreground">
        Agencia no encontrada.
      </div>
    )
  }

  const filtrados = data.vehiculos.filter((v) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return `${v.marca} ${v.modelo} ${v.version ?? ""} ${v.anio}`.toLowerCase().includes(q)
  })

  const fmtPrecio = (n: number, moneda: string) =>
    moneda === "USD"
      ? `USD ${n.toLocaleString("es-AR")}`
      : n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })

  const waDigits = (data.empresa.telefono ?? "").replace(/\D/g, "")

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto max-w-6xl px-4 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{data.empresa.nombre}</h1>
            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground mt-1">
              {data.empresa.direccion && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" /> {data.empresa.direccion}
                </span>
              )}
              {data.empresa.telefono && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" /> {data.empresa.telefono}
                </span>
              )}
            </div>
          </div>
          <Input
            placeholder="Buscar marca, modelo o año..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs"
          />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        {filtrados.length === 0 ? (
          <div className="py-16 text-center text-muted-foreground space-y-2">
            <Car className="h-10 w-10 mx-auto opacity-40" />
            <p className="text-sm">No hay vehículos disponibles con ese criterio.</p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filtrados.map((v) => {
              const msg = `Hola ${data.empresa.nombre}, me interesa el ${v.marca} ${v.modelo} ${v.anio} (${fmtPrecio(v.precioVenta, v.moneda)}).`
              return (
                <Card key={v.id} className="overflow-hidden flex flex-col">
                  <div className="aspect-[16/10] bg-muted flex items-center justify-center overflow-hidden">
                    {v.fotos[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={v.fotos[0]}
                        alt={`${v.marca} ${v.modelo}`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Car className="h-12 w-12 text-muted-foreground/40" />
                    )}
                  </div>
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base">
                        {v.marca} {v.modelo} {v.version ?? ""}
                      </CardTitle>
                      <Badge variant="outline">{v.anio}</Badge>
                    </div>
                    <p className="text-xl font-bold text-primary">
                      {fmtPrecio(v.precioVenta, v.moneda)}
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="secondary">{v.kilometros.toLocaleString("es-AR")} km</Badge>
                        <Badge variant="secondary">{v.combustible}</Badge>
                        <Badge variant="secondary">{v.transmision}</Badge>
                      </div>
                      {v.observaciones && (
                        <p className="text-xs text-muted-foreground line-clamp-2">{v.observaciones}</p>
                      )}
                    </div>

                    <div className="flex gap-2 pt-2">
                      {waDigits && (
                        <Button className="flex-1" size="sm" asChild>
                          <a
                            href={`https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
                            WhatsApp
                          </a>
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => {
                          setLeadVehiculoId(v.id)
                          setSentOk(false)
                        }}
                      >
                        <Send className="h-3.5 w-3.5 mr-1.5" />
                        Consultar
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </main>

      <Dialog
        open={leadVehiculoId !== null}
        onOpenChange={(o) => {
          if (!o) setLeadVehiculoId(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enviar consulta a {data.empresa.nombre}</DialogTitle>
          </DialogHeader>
          {sentOk ? (
            <p className="text-sm py-4 text-emerald-600 font-medium">
              ¡Consulta recibida! Un asesor de la agencia te responderá a la brevedad.
            </p>
          ) : (
            <form onSubmit={enviarConsulta} className="space-y-3 pt-2">
              <Input
                required
                placeholder="Tu nombre *"
                value={leadNombre}
                onChange={(e) => setLeadNombre(e.target.value)}
              />
              <Input
                required
                placeholder="Tu WhatsApp o teléfono *"
                value={leadTel}
                onChange={(e) => setLeadTel(e.target.value)}
              />
              <Input
                placeholder="¿Entregás usado en permuta o consultás financiación?"
                value={leadNotas}
                onChange={(e) => setLeadNotas(e.target.value)}
              />
              <Button type="submit" className="w-full" disabled={sending}>
                {sending ? "Enviando..." : "Enviar consulta"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
