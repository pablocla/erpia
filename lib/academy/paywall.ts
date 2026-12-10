import { parseVideoRef, type VideoProvider } from "@/lib/academy/video-provider"

export type LeccionFuente = {
  id: number
  titulo: string
  descripcion?: string | null
  orden: number
  tipo: string
  videoProvider?: string | null
  videoRef?: string | null
  duracionSeg?: number | null
  esPreview: boolean
  fechaVivo?: Date | string | null
  adjuntosJson?: unknown
}

export type LeccionPublica = {
  id: number
  titulo: string
  descripcion: string | null
  orden: number
  tipo: string
  duracionSeg: number | null
  esPreview: boolean
  fechaVivo: string | null
  videoProvider?: VideoProvider
  videoRef?: string
  embedUrl?: string | null
  joinUrl?: string | null
  adjuntos?: unknown
}

/**
 * Temario público. `videoRef` (y el embed) solo existen si `esPreview` es true.
 * Una lección paga no lleva la clave.
 */
export function proyectarLeccionPublica(leccion: LeccionFuente): LeccionPublica {
  const base: LeccionPublica = {
    id: leccion.id,
    titulo: leccion.titulo,
    descripcion: leccion.descripcion ?? null,
    orden: leccion.orden,
    tipo: leccion.tipo,
    duracionSeg: leccion.duracionSeg ?? null,
    esPreview: leccion.esPreview,
    fechaVivo: leccion.fechaVivo ? new Date(leccion.fechaVivo).toISOString() : null,
  }
  if (!leccion.esPreview) return base
  if (leccion.adjuntosJson != null) base.adjuntos = leccion.adjuntosJson
  if (!leccion.videoProvider || !leccion.videoRef) return base
  const playback = parseVideoRef(leccion.videoProvider as VideoProvider, leccion.videoRef)
  if (!playback.ok) {
    base.videoProvider = leccion.videoProvider as VideoProvider
    base.videoRef = leccion.videoRef
    return base
  }
  base.videoProvider = playback.provider
  base.videoRef = playback.videoRef
  base.embedUrl = playback.embedUrl
  base.joinUrl = playback.joinUrl
  return base
}

export function contieneVideoRefPago(payload: unknown, secretos: string[]): boolean {
  const json = JSON.stringify(payload)
  return secretos.filter(Boolean).some((secreto) => json.includes(secreto))
}
