"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import QRCode from "qrcode"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ArrowLeft, Printer, QrCode } from "lucide-react"

interface MesaQr {
  id: number
  numero: number
  salonId: number
  salonNombre: string
  path: string
}

interface MesaQrConImagen extends MesaQr {
  url: string
  qr: string
}

export default function MesasQrPage() {
  const [mesas, setMesas] = useState<MesaQrConImagen[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const token = localStorage.getItem("token")
      const res = await fetch("/api/hospitalidad/mesas/qr", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      })
      const json = (await res.json().catch(() => null)) as { success?: boolean; mesas?: MesaQr[]; error?: string } | null
      if (!res.ok || !json?.success || !json.mesas) throw new Error(json?.error ?? "No se pudieron cargar las mesas")
      const origin = window.location.origin
      const conQr = await Promise.all(
        json.mesas.map(async (m) => {
          const url = `${origin}${m.path}`
          const qr = await QRCode.toDataURL(url, { width: 240, margin: 1, errorCorrectionLevel: "M" })
          return { ...m, url, qr }
        }),
      )
      setMesas(conQr)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon">
            <Link href="/dashboard/hospitalidad" aria-label="Volver">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <QrCode className="h-5 w-5" /> QR por mesa
          </h1>
        </div>
        <Button variant="outline" onClick={() => window.print()} disabled={mesas.length === 0}>
          <Printer className="mr-2 h-4 w-4" /> Imprimir
        </Button>
      </div>
      <p className="text-sm text-muted-foreground print:hidden">
        Cada QR abre la carta con el carrito de esa mesa. El pedido entra como comanda real y aparece en la pantalla de cocina/barra.
      </p>

      {loading && <p className="text-sm text-muted-foreground">Cargando…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && mesas.length === 0 && (
        <p className="text-sm text-muted-foreground">No hay mesas configuradas.</p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {mesas.map((m) => (
          <Card key={m.id} className="break-inside-avoid">
            <CardHeader className="pb-1">
              <CardTitle className="text-center text-lg">Mesa {m.numero}</CardTitle>
              <p className="text-center text-xs text-muted-foreground">{m.salonNombre}</p>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.qr} alt={`QR mesa ${m.numero}`} className="h-40 w-40" />
              <a href={m.url} target="_blank" rel="noreferrer" className="break-all text-center text-[10px] text-muted-foreground underline print:no-underline">
                {m.url}
              </a>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
