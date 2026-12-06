"use client"

import { useState } from "react"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { AfipConnectionTest } from "@/components/fiscal/afip-connection-test"
import { useToast } from "@/hooks/use-toast"
import { getAuthHeaders } from "@/lib/stores/auth-store"
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  KeyRound,
  ShieldCheck,
  Upload,
} from "lucide-react"

interface ArcaSelfServiceWizardProps {
  cuit: string
  onCuitChange: (value: string) => void
  tieneCertificado: boolean
  puedeEditar: boolean
  cargandoEmpresa: boolean
  onCertificadosGuardados: () => Promise<void> | void
}

export function ArcaSelfServiceWizard({
  cuit,
  onCuitChange,
  tieneCertificado,
  puedeEditar,
  cargandoEmpresa,
  onCertificadosGuardados,
}: ArcaSelfServiceWizardProps) {
  const { toast } = useToast()
  const [generandoCsr, setGenerandoCsr] = useState(false)
  const [csrGenerado, setCsrGenerado] = useState(false)
  const [subiendoCert, setSubiendoCert] = useState(false)
  const [crtFile, setCrtFile] = useState<File | null>(null)
  const [keyFile, setKeyFile] = useState<File | null>(null)
  const [mostrarKeyManual, setMostrarKeyManual] = useState(false)

  const cuitLimpio = cuit.replace(/\D/g, "")
  const cuitValido = cuitLimpio.length === 11

  async function handleGenerarCsr() {
    if (!puedeEditar) return
    if (!cuitValido) {
      toast({
        title: "CUIT inválido",
        description: "Ingresá los 11 dígitos del CUIT antes de generar la solicitud.",
        variant: "destructive",
      })
      return
    }

    setGenerandoCsr(true)
    try {
      const res = await fetch("/api/afip/generar-csr", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ cuit: cuitLimpio }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.csrPem) {
        toast({
          title: "No se pudo generar el CSR",
          description: data.error || `Error ${res.status}`,
          variant: "destructive",
        })
        return
      }

      const blob = new Blob([data.csrPem], { type: "application/pkcs10" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = data.filename || `claver-arca-${cuitLimpio}.csr`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)

      setCsrGenerado(true)
      toast({
        title: "Solicitud .csr descargada",
        description: "Tu clave privada quedó guardada cifrada. Subí el .csr en ARCA y bajá el .crt.",
      })
    } catch {
      toast({
        title: "Error de conexión",
        description: "No se pudo generar la solicitud ARCA.",
        variant: "destructive",
      })
    } finally {
      setGenerandoCsr(false)
    }
  }

  async function handleSubirCertificado() {
    if (!puedeEditar) {
      toast({
        title: "Solo lectura",
        description: "No tenés permisos para subir certificados.",
        variant: "destructive",
      })
      return
    }
    if (!cuitValido) {
      toast({
        title: "CUIT faltante",
        description: "Completá los 11 dígitos del CUIT de la empresa.",
        variant: "destructive",
      })
      return
    }
    if (!crtFile) {
      toast({
        title: "Falta el certificado (.crt)",
        description: "Seleccioná el archivo .crt que descargaste desde ARCA.",
        variant: "destructive",
      })
      return
    }

    setSubiendoCert(true)
    try {
      const crtText = await crtFile.text()
      const formData = new FormData()
      formData.append("cuit", cuitLimpio)
      formData.append("certificadoCRT", crtText)
      if (keyFile) {
        const keyText = await keyFile.text()
        formData.append("certificadoKEY", keyText)
      }

      const res = await fetch("/api/afip/subir-certificados", {
        method: "POST",
        headers: getAuthHeaders(),
        body: formData,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast({
          title: "No se pudo activar el certificado",
          description: data.error || `Error ${res.status}`,
          variant: "destructive",
        })
        return
      }

      setCrtFile(null)
      setKeyFile(null)
      await onCertificadosGuardados()
      toast({
        title: "Certificado activado",
        description: "Ya podés probar la conexión y facturar con ARCA.",
      })
    } catch {
      toast({
        title: "Error de red",
        description: "No se pudo subir el certificado.",
        variant: "destructive",
      })
    } finally {
      setSubiendoCert(false)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Activá Factura Electrónica ARCA
            </CardTitle>
            <CardDescription>
              Habilitá tu facturación en 4 pasos simples, sin usar consola ni OpenSSL.
            </CardDescription>
          </div>
          <Badge variant={tieneCertificado ? "default" : "secondary"}>
            {tieneCertificado ? "Certificado activo" : "Pendiente"}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Paso 1: CUIT + generar CSR */}
        <div className="rounded-lg border p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold">1. Generá tu solicitud digital (.csr)</p>
            {csrGenerado && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                CSR descargado
              </span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="arca-cuit-wizard">CUIT de la empresa</Label>
              <Input
                id="arca-cuit-wizard"
                value={cuit}
                onChange={(e) => onCuitChange(e.target.value)}
                disabled={!puedeEditar || cargandoEmpresa}
                placeholder="30-71234567-9"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={handleGenerarCsr}
              disabled={!puedeEditar || generandoCsr || cargandoEmpresa}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              {generandoCsr ? "Generando..." : "Generar y descargar .csr"}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Guardamos tu clave privada cifrada automáticamente en Claver. Nunca necesitás abrir una terminal.
          </p>
        </div>

        {/* Paso 2: Instrucciones en portal ARCA */}
        <div className="rounded-lg border bg-muted/30 p-3.5 space-y-1.5">
          <p className="text-xs font-semibold">2. Autorizá el servicio en el portal ARCA (ex AFIP)</p>
          <ol className="list-decimal list-inside text-xs text-muted-foreground space-y-1">
            <li>
              Entrá con Clave Fiscal a <strong>Administración de Certificados Digitales</strong> (o{" "}
              <strong>WSASS</strong> para homologación), subí el <code>.csr</code> y descargá el{" "}
              <code>.crt</code>.
            </li>
            <li>
              En <strong>Administrador de Relaciones</strong>, asociá el servicio{" "}
              <strong>Facturación Electrónica (WSFE)</strong> al certificado que creaste.
            </li>
            <li>
              En <strong>Puntos de Venta y Domicilios</strong>, creá un punto de venta para{" "}
              <strong>Web Services</strong> (RECE / Factura en línea WS).
            </li>
          </ol>
        </div>

        {/* Paso 3: Subir .crt (y .key solo opcional) */}
        <div className="rounded-lg border p-3.5 space-y-3">
          <p className="text-xs font-semibold">3. Subí el certificado (.crt) que te devolvió ARCA</p>
          <div className="space-y-1.5">
            <Label htmlFor="arca-crt-input">Archivo .crt firmado por ARCA</Label>
            <Input
              id="arca-crt-input"
              type="file"
              accept=".crt,.pem"
              onChange={(e) => setCrtFile(e.target.files?.[0] ?? null)}
              disabled={!puedeEditar}
            />
          </div>

          <button
            type="button"
            onClick={() => setMostrarKeyManual((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <KeyRound className="h-3.5 w-3.5" />
            ¿Ya tenés tu propia clave .key de otro sistema?
            {mostrarKeyManual ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {mostrarKeyManual && (
            <div className="space-y-1.5 pt-1">
              <Label htmlFor="arca-key-input">Clave privada (.key) existente (opcional)</Label>
              <Input
                id="arca-key-input"
                type="file"
                accept=".key,.pem"
                onChange={(e) => setKeyFile(e.target.files?.[0] ?? null)}
                disabled={!puedeEditar}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              onClick={handleSubirCertificado}
              disabled={!puedeEditar || subiendoCert || !crtFile}
              className="gap-2"
            >
              <Upload className="h-4 w-4" />
              {subiendoCert ? "Validando..." : "Guardar y activar certificado"}
            </Button>
          </div>
        </div>

        {/* Paso 4: Test conexión */}
        <div className="rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold">4. Probá la conexión con ARCA</p>
            <p className="text-[11px] text-muted-foreground">
              {tieneCertificado
                ? "Verificá que el token WSAA responda bien antes de facturar."
                : "Primero completá el paso 3 para habilitar la prueba."}
            </p>
          </div>
          <AfipConnectionTest
            cuit={cuit}
            disabled={!puedeEditar || !tieneCertificado}
          />
        </div>
      </CardContent>
    </Card>
  )
}
