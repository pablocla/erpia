import { prisma } from "@/lib/prisma"
import { cursoDemoAutosPublico, DEMO_AUTOS_SLUG } from "@/lib/academy/demo-autos"
import { proyectarLeccionPublica, type LeccionFuente } from "@/lib/academy/paywall"
import { parseVideoRef, type VideoProvider } from "@/lib/academy/video-provider"

type Branding = {
  logoUrl: string | null
  colorPrimario: string
  nombreAcademia: string
  customDomain: string | null
}

function brandingDe(json: unknown, nombre: string): Branding {
  const raw = json && typeof json === "object" ? (json as Record<string, unknown>) : {}
  return {
    logoUrl: typeof raw.logoUrl === "string" ? raw.logoUrl : null,
    colorPrimario: typeof raw.colorPrimario === "string" ? raw.colorPrimario : "#14532d",
    nombreAcademia: typeof raw.nombreAcademia === "string" ? raw.nombreAcademia : nombre,
    customDomain: typeof raw.customDomain === "string" ? raw.customDomain : null,
  }
}

function trailerEmbed(provider: string | null, ref: string | null): string | null {
  if (!provider || !ref) return null
  const parsed = parseVideoRef(provider as VideoProvider, ref)
  return parsed.ok ? parsed.embedUrl : null
}

export async function cargarCursoPublico(slug: string) {
  const curso = await prisma.academyCurso.findFirst({
    where: { slug, estado: "publicado" },
    include: {
      modulos: {
        orderBy: { orden: "asc" },
        include: { lecciones: { orderBy: { orden: "asc" } } },
      },
    },
  })

  if (!curso) {
    if (slug === DEMO_AUTOS_SLUG) return { ok: true as const, curso: cursoDemoAutosPublico() }
    return { ok: false as const, status: 404, error: "Curso no encontrado" }
  }

  return {
    ok: true as const,
    curso: {
      virtual: false,
      slug: curso.slug,
      titulo: curso.titulo,
      subtitulo: curso.subtitulo,
      descripcion: curso.descripcion,
      portadaUrl: curso.portadaUrl,
      trailerProvider: curso.trailerProvider,
      trailerRef: curso.trailerRef,
      trailerEmbedUrl: trailerEmbed(curso.trailerProvider, curso.trailerRef),
      precioArs: Number(curso.precioArs),
      precioUsd: Number(curso.precioUsd),
      cuotasMax: curso.cuotasMax,
      monedaDefault: curso.monedaDefault,
      estado: curso.estado,
      branding: brandingDe(curso.brandingJson, curso.titulo),
      herramientaEmbebida: curso.herramientaEmbebida,
      comisionAfiliadoPct: Number(curso.comisionAfiliadoPct),
      pixelId: curso.pixelId,
      modulos: curso.modulos.map((modulo) => ({
        id: modulo.id,
        titulo: modulo.titulo,
        orden: modulo.orden,
        lecciones: modulo.lecciones.map((leccion) =>
          proyectarLeccionPublica({
            id: leccion.id,
            titulo: leccion.titulo,
            descripcion: leccion.descripcion,
            orden: leccion.orden,
            tipo: leccion.tipo,
            videoProvider: leccion.videoProvider,
            videoRef: leccion.videoRef,
            duracionSeg: leccion.duracionSeg,
            esPreview: leccion.esPreview,
            fechaVivo: leccion.fechaVivo,
            adjuntosJson: leccion.adjuntosJson,
          } satisfies LeccionFuente),
        ),
      })),
    },
  }
}
