import { parseVideoRef, type VideoProvider } from "@/lib/academy/video-provider"
import { esCreadorAcademy } from "@/lib/academy/roles"

export type LeccionPlay = {
  id: number
  empresaId: number
  cursoId: number
  slug: string
  titulo: string
  esPreview: boolean
  videoProvider: string | null
  videoRef: string | null
  tipo: string
  fechaVivo: string | null
}

export type MatriculaPlay = {
  id: number
  empresaId: number
  cursoId: number
  estado: string
  emailAlumno: string
  nombreAlumno: string
}

export type JwtPlay = { empresaId: number; rol: string; email: string }

export type DecisionPlay =
  | {
      ok: true
      watermarkEmail: string
      provider: VideoProvider | null
      videoRef: string | null
      embedUrl: string | null
      joinUrl: string | null
      titulo: string
      fechaVivo: string | null
      tipo: string
    }
  | { ok: false; status: 401 | 402 | 403 | 404 | 503; error: string; regularizarUrl?: string }

export function decidirReproduccion(input: {
  leccion: LeccionPlay | null
  matricula: MatriculaPlay | null
  jwt: JwtPlay | null
}): DecisionPlay {
  const { leccion, matricula, jwt } = input
  if (!leccion) return { ok: false, status: 404, error: "Clase no encontrada" }
  if (jwt && jwt.empresaId !== leccion.empresaId) {
    return { ok: false, status: 404, error: "Clase no encontrada" }
  }
  if (matricula && (matricula.empresaId !== leccion.empresaId || matricula.cursoId !== leccion.cursoId)) {
    return { ok: false, status: 404, error: "Clase no encontrada" }
  }

  if (matricula?.estado === "pausada_mora") {
    return {
      ok: false,
      status: 402,
      error: "Cuota pendiente. Regularizá tu pago para retomar el acceso.",
      regularizarUrl: `/academia/${leccion.slug}?regularizar=1`,
    }
  }

  const creador = Boolean(jwt && jwt.empresaId === leccion.empresaId && esCreadorAcademy(jwt.rol))
  const activa = matricula?.estado === "activa"
  const previewLibre = leccion.esPreview && !matricula
  if (!activa && !creador && !previewLibre) {
    if (matricula) return { ok: false, status: 403, error: "Tu matrícula no está activa" }
    return { ok: false, status: 401, error: "Necesitás una matrícula activa para ver esta clase" }
  }

  const watermarkEmail = matricula?.emailAlumno || jwt?.email || "alumno"
  if (!leccion.videoProvider || !leccion.videoRef) {
    return {
      ok: true,
      watermarkEmail,
      provider: null,
      videoRef: null,
      embedUrl: null,
      joinUrl: null,
      titulo: leccion.titulo,
      fechaVivo: leccion.fechaVivo,
      tipo: leccion.tipo,
    }
  }

  const playback = parseVideoRef(leccion.videoProvider as VideoProvider, leccion.videoRef)
  if (!playback.ok) {
    return { ok: false, status: playback.status === 503 ? 503 : 403, error: playback.error }
  }
  // 503 no está en el union de DecisionPlay de fallo de acceso. Lo mapeo abajo.
  return {
    ok: true,
    watermarkEmail,
    provider: playback.provider,
    videoRef: playback.videoRef,
    embedUrl: playback.embedUrl,
    joinUrl: playback.joinUrl,
    titulo: leccion.titulo,
    fechaVivo: leccion.fechaVivo,
    tipo: leccion.tipo,
  }
}
