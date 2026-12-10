"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import QRCode from "qrcode"
import { useAuthFetch } from "@/hooks/use-auth-fetch"
import { authFetch } from "@/lib/stores/auth-store"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Download, Printer } from "lucide-react"
import type { CertificadoVista } from "@/lib/fumigacion/certificado-publico"

export default function CertificadoFumigacionPage() {
  const rawId = useParams().id
  const id = Array.isArray(rawId) ? rawId[0] : rawId
  const router = useRouter()
  const { data, error, isLoading } = useAuthFetch<CertificadoVista>(
    id ? `/api/fumigacion/certificado/${id}/vista` : null,
  )
  const [qr, setQr] = useState<string | null>(null)
  const fallo = error as { status?: number } | undefined

  useEffect(() => {
    if (!data?.verifyUrl) {
      setQr(null)
      return
    }
    let cancel = false
    QRCode.toDataURL(data.verifyUrl, { margin: 1, width: 180, errorCorrectionLevel: "M" })
      .then((url) => {
        if (!cancel) setQr(url)
      })
      .catch(() => {
        if (!cancel) setQr(null)
      })
    return () => {
      cancel = true
    }
  }, [data?.verifyUrl])

  async function descargarPdf() {
    if (!id || !data) return
    const res = await authFetch(`/api/fumigacion/certificado/${id}`)
    if (!res.ok) return
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `Certificado_${data.numero}.pdf`
    link.click()
    URL.revokeObjectURL(url)
  }

  if (isLoading) {
    return <div className="p-8 text-center text-muted-foreground">Cargando certificado...</div>
  }
  if (fallo?.status === 404 || !data) {
    return (
      <div className="p-8 text-center text-red-600">
        No se encontró la orden de esta empresa.
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-100 p-4 md:p-8 font-sans">
      <div className="mx-auto max-w-3xl bg-white print:bg-white print:shadow-none">
        <div className="sticky top-0 z-10 flex flex-wrap gap-2 border-b bg-neutral-50 p-4 print:hidden">
          <Button variant="outline" onClick={() => router.back()}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Volver
          </Button>
          <div className="flex-1" />
          <Button variant="outline" onClick={() => void descargarPdf()}>
            <Download className="mr-2 h-4 w-4" /> PDF
          </Button>
          <Button onClick={() => window.print()} className="bg-black text-white hover:bg-gray-800">
            <Printer className="mr-2 h-4 w-4" /> Imprimir
          </Button>
        </div>

        <div className="space-y-8 p-8 text-black md:p-12" id="certificado-print">
          <div className="flex items-start justify-between border-b-2 border-black pb-6">
            <div>
              <h1 className="text-lg font-semibold tracking-tight sm:text-xl">Certificado de fumigación</h1>
              <h2 className="mt-1 text-xl font-medium text-neutral-600">Control de plagas</h2>
              <p className="mt-3 text-sm font-semibold">{data.empresaRazonSocial}</p>
              <p className="text-sm">CUIT {data.empresaCuit}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-bold text-neutral-500">Orden de trabajo</p>
              <p className="font-mono text-2xl">{String(data.numero).padStart(6, "0")}</p>
              <p className="mt-2 text-sm text-neutral-500">Fecha: {data.fecha}</p>
              <p className="text-sm font-semibold">Estado: {data.estado}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4">
              <h3 className="mb-2 text-xs font-bold text-neutral-500">Servicio</h3>
              <p className="text-sm"><span className="font-semibold">Tipo:</span> {data.tipoServicio}</p>
              <p className="mt-1 text-sm"><span className="font-semibold">Plaga:</span> {data.plaga}</p>
              <p className="mt-1 text-sm"><span className="font-semibold">Sitio:</span> {data.sitio}</p>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4">
              <h3 className="mb-2 text-xs font-bold text-neutral-500">Vigencia y domicilio</h3>
              <p className="text-sm font-semibold text-red-700">
                Vigencia: {data.vigencia ?? "Sin vigencia informada"}
              </p>
              <p className="mt-2 text-sm">{data.domicilioServicio}</p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2 pt-4">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="QR de verificación del certificado" className="h-36 w-36" />
            ) : null}
            <p className="max-w-md break-all text-center text-xs text-neutral-500">{data.verifyUrl}</p>
            <p className="text-center text-xs text-neutral-400">
              El inspector verifica este certificado en el enlace del QR. No es una factura.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
