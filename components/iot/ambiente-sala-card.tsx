"use client"

import { useEffect, useMemo, useState } from "react"
import { Activity, Droplets, Gauge, Thermometer } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useAuthFetch } from "@/hooks/use-auth-fetch"
import { authFetch } from "@/lib/stores"
import { cn } from "@/lib/utils"
import {
  evaluarAmbienteSala,
  type EtapaCultivo,
  type SemaforoSala,
} from "@/lib/iot/vpd-cannabis"

const ETAPAS: { value: EtapaCultivo; label: string }[] = [
  { value: "esqueje", label: "Esqueje" },
  { value: "vegetativo", label: "Vegetativo" },
  { value: "floracion", label: "Floración" },
  { value: "secado", label: "Secado" },
]

const TONO: Record<SemaforoSala, string> = {
  optimo:
    "border-[var(--status-success-border)] bg-[var(--status-success-muted)] text-[var(--status-success-foreground)]",
  alerta:
    "border-[var(--status-warning-border)] bg-[var(--status-warning-muted)] text-[var(--status-warning-foreground)]",
  critico:
    "border-[var(--status-error-border)] bg-[var(--status-error-muted)] text-[var(--status-error-foreground)]",
}

const PUNTO: Record<SemaforoSala, string> = {
  optimo: "bg-[var(--status-success)]",
  alerta: "bg-[var(--status-warning)]",
  critico: "bg-[var(--status-error)]",
}

const SEM_LABEL: Record<SemaforoSala, string> = {
  optimo: "Óptimo",
  alerta: "Alerta",
  critico: "Crítico",
}

interface DispositivoLista {
  id: number
  nombre: string
  codigo: string
  activo: boolean
}

interface LecturaLista {
  valor: number
  unidad: string
  dispositivo?: { id: number } | null
}

interface Simulacion {
  semaforo: SemaforoSala
  vpdKpa: number
  recomendaciones: string[]
  tempC: number
  humedadPct: number
  co2Ppm: number | null
  ph: number | null
  ec: number | null
  persistido: boolean
  dispositivoNombre: string | null
  etapa: EtapaCultivo
}

function fmt(valor: number, digits: number): string {
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(valor)
}

function Tile({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: string
  icon: typeof Thermometer
}) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5 text-[var(--primary)]" />
        {label}
      </div>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  )
}

export function AmbienteSalaCard({ className }: { className?: string }) {
  const { data: dispositivos, isLoading, error } = useAuthFetch<DispositivoLista[]>("/api/iot/dispositivos")
  const { data: lecturas } = useAuthFetch<LecturaLista[]>("/api/iot/lecturas?limit=40")
  const [etapa, setEtapa] = useState<EtapaCultivo>("floracion")
  const [selected, setSelected] = useState("")
  const [pending, setPending] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")
  const [simulado, setSimulado] = useState<Simulacion | null>(null)

  const lista = Array.isArray(dispositivos) ? dispositivos : []
  const cargando = isLoading || (dispositivos === undefined && !error)
  const noHay = !cargando && lista.length === 0

  useEffect(() => {
    if (selected || !Array.isArray(dispositivos) || dispositivos.length === 0) return
    const primero = dispositivos.find((d) => d.activo) ?? dispositivos[0]
    if (primero) setSelected(String(primero.id))
  }, [dispositivos, selected])

  const vivo = useMemo(() => {
    if (!Array.isArray(lecturas) || !selected) return null
    const id = Number(selected)
    const propias = lecturas.filter((l) => l.dispositivo?.id === id)
    const temp = propias.find((l) => l.unidad === "°C")
    const hr = propias.find((l) => l.unidad === "%")
    if (!temp || !hr) return null
    const ev = evaluarAmbienteSala(etapa, { tempC: temp.valor, humedadPct: hr.valor })
    return { ...ev, tempC: temp.valor, humedadPct: hr.valor }
  }, [lecturas, selected, etapa])

  const vista = simulado
    ? {
        semaforo: simulado.semaforo,
        vpdKpa: simulado.vpdKpa,
        recomendaciones: simulado.recomendaciones,
        tempC: simulado.tempC,
        humedadPct: simulado.humedadPct,
      }
    : vivo

  async function simular() {
    setPending(true)
    setErrorMsg("")
    try {
      const res = await authFetch("/api/iot/simular", {
        method: "POST",
        body: JSON.stringify({
          etapa,
          ...(selected ? { dispositivoId: Number(selected) } : {}),
        }),
      })
      const data = (await res.json().catch(() => ({}))) as Partial<Simulacion> & { error?: string }
      if (!res.ok) {
        setErrorMsg(data.error || "No se pudo simular la lectura")
        return
      }
      if (typeof data.vpdKpa !== "number" || (data.semaforo !== "optimo" && data.semaforo !== "alerta" && data.semaforo !== "critico")) {
        setErrorMsg("La simulación no devolvió el VPD")
        return
      }
      setSimulado({
        semaforo: data.semaforo,
        vpdKpa: data.vpdKpa,
        recomendaciones: Array.isArray(data.recomendaciones) ? data.recomendaciones : [],
        tempC: typeof data.tempC === "number" ? data.tempC : 0,
        humedadPct: typeof data.humedadPct === "number" ? data.humedadPct : 0,
        co2Ppm: typeof data.co2Ppm === "number" ? data.co2Ppm : null,
        ph: typeof data.ph === "number" ? data.ph : null,
        ec: typeof data.ec === "number" ? data.ec : null,
        persistido: Boolean(data.persistido),
        dispositivoNombre: data.dispositivoNombre ?? null,
        etapa: data.etapa ?? etapa,
      })
    } catch {
      setErrorMsg("No se pudo simular la lectura")
    } finally {
      setPending(false)
    }
  }

  const nota = simulado
    ? simulado.persistido
      ? `Lectura de demo guardada en ${simulado.dispositivoNombre ?? "el sensor"}.`
      : "Sin sensor activo: se calculó el VPD y no se guardó."
    : vivo
      ? "Última telemetría en °C y %."
      : null

  return (
    <Card className={cn(className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="h-4 w-4 text-[var(--primary)]" />
            Ambiente IoT por sala
          </CardTitle>
          <p className="text-sm text-muted-foreground">Semáforo de VPD para la sala de cultivo.</p>
        </div>
        {vista && (
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", TONO[vista.semaforo])}>
            <span className={cn("h-2 w-2 rounded-full", PUNTO[vista.semaforo])} />
            {SEM_LABEL[vista.semaforo]}
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Etapa</p>
            <Select
              value={etapa}
              onValueChange={(value) => {
                setEtapa(value as EtapaCultivo)
                setSimulado(null)
              }}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ETAPAS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {lista.length > 0 && selected && (
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Sensor</p>
              <Select value={selected} onValueChange={(value) => { setSelected(value); setSimulado(null) }}>
                <SelectTrigger className="w-[220px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {lista.map((d) => (
                    <SelectItem key={d.id} value={String(d.id)}>
                      {d.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button type="button" onClick={simular} disabled={pending} className="gap-2">
            <Activity className="h-4 w-4" />
            {pending ? "Simulando..." : "Simular lectura de sensor"}
          </Button>
        </div>

        {cargando && <p className="text-sm text-muted-foreground">Cargando sensores...</p>}

        {noHay && (
          <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            No hay dispositivos IoT en esta empresa. Simulá una lectura para la demo: el VPD se calcula igual y no se guarda.
          </div>
        )}

        {errorMsg && (
          <Alert variant="destructive">
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}

        {vista && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Tile label="Temperatura" value={`${fmt(vista.tempC, 1)} °C`} icon={Thermometer} />
              <Tile label="Humedad" value={`${fmt(vista.humedadPct, 1)} %`} icon={Droplets} />
              <Tile label="VPD" value={`${fmt(vista.vpdKpa, 3)} kPa`} icon={Gauge} />
            </div>
            {simulado && simulado.etapa !== "secado" && (
              <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                {simulado.co2Ppm != null && <span>CO₂ {fmt(simulado.co2Ppm, 0)} ppm</span>}
                {simulado.ph != null && <span>pH {fmt(simulado.ph, 1)}</span>}
                {simulado.ec != null && <span>EC {fmt(simulado.ec, 1)} mS/cm</span>}
              </div>
            )}
            <ul className="space-y-1 text-sm">
              {vista.recomendaciones.length === 0 ? (
                <li className="text-muted-foreground">Sin recomendaciones.</li>
              ) : (
                vista.recomendaciones.map((texto, index) => <li key={`${index}-${texto}`}>{texto}</li>)
              )}
            </ul>
            {nota && <p className="text-xs text-muted-foreground">{nota}</p>}
          </div>
        )}

        {!cargando && !noHay && !vista && (
          <p className="text-sm text-muted-foreground">
            Todavía no hay temperatura y humedad para este sensor. Simulá una lectura para ver el semáforo.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
