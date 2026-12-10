import { proyectarLeccionPublica, type LeccionFuente } from "@/lib/academy/paywall"
import { parseVideoRef } from "@/lib/academy/video-provider"

export const DEMO_AUTOS_SLUG = "demo-autos"

/** videoRef de lecciones pagas del demo. El endpoint público no puede devolverlo. */
export const DEMO_AUTOS_REFS_PAGOS = ["PAGO-SECRETO-NO-FILTRAR", "VIVO-SECRETO-NO-FILTRAR"] as const

type ModuloDemo = {
  id: number
  titulo: string
  orden: number
  lecciones: LeccionFuente[]
}

const MODULOS: ModuloDemo[] = [
  {
    id: 1,
    titulo: "Tasar antes de publicar",
    orden: 1,
    lecciones: [
      {
        id: 101,
        titulo: "Cómo leer el precio de mercado",
        descripcion: "Clase abierta. Después el campus usa el tasador de Claver.",
        orden: 1,
        tipo: "video",
        videoProvider: "youtube",
        videoRef: "https://www.youtube.com/watch?v=M7lc1UVf-VE",
        duracionSeg: 480,
        esPreview: true,
      },
      {
        id: 102,
        titulo: "Checklist de compra y papeles",
        descripcion: "Qué mirar en el usado antes de transferir.",
        orden: 2,
        tipo: "video",
        videoProvider: "youtube",
        videoRef: DEMO_AUTOS_REFS_PAGOS[0],
        duracionSeg: 960,
        esPreview: false,
      },
    ],
  },
  {
    id: 2,
    titulo: "Cerrar y entregar",
    orden: 2,
    lecciones: [
      {
        id: 201,
        titulo: "Vivo de rol play de cierre",
        descripcion: "Encuentro en vivo para practicar la seña.",
        orden: 1,
        tipo: "vivo",
        videoProvider: "external_live",
        videoRef: DEMO_AUTOS_REFS_PAGOS[1],
        duracionSeg: 3600,
        esPreview: false,
        fechaVivo: "2026-12-18T22:00:00.000Z",
      },
      {
        id: 202,
        titulo: "Planilla de costos del usado",
        descripcion: "Recurso para bajar a la operación.",
        orden: 2,
        tipo: "recurso",
        duracionSeg: 0,
        esPreview: true,
        adjuntosJson: [{ nombre: "Costos del usado", href: "/calcular-precio" }],
      },
    ],
  },
]

export function cursoDemoAutosFuente() {
  const trailer = parseVideoRef("youtube", "https://www.youtube.com/watch?v=M7lc1UVf-VE")
  return {
    virtual: true as const,
    slug: DEMO_AUTOS_SLUG,
    titulo: "Compra y venta de autos: del anuncio al cierre",
    subtitulo: "Tasación, negociación y entrega para concesionarias e influencers.",
    descripcion:
      "Un curso de muestra para venderle la academia a un influencer de autos. La primera clase es abierta. El resto se desbloquea con la matrícula. Incluye el tasador de Claver.",
    portadaUrl: null as string | null,
    trailerProvider: trailer.ok ? trailer.provider : "youtube",
    trailerRef: trailer.ok ? trailer.videoRef : "M7lc1UVf-VE",
    trailerEmbedUrl: trailer.ok ? trailer.embedUrl : null,
    precioArs: 89000,
    precioUsd: 79,
    cuotasMax: 3,
    monedaDefault: "ARS" as const,
    estado: "publicado" as const,
    branding: {
      logoUrl: null as string | null,
      colorPrimario: "#14532d",
      nombreAcademia: "Academia del Auto",
      customDomain: null as string | null,
    },
    herramientaEmbebida: "tasar" as const,
    comisionAfiliadoPct: 20,
    pixelId: null as string | null,
    modulos: MODULOS,
  }
}

export function cursoDemoAutosPublico() {
  const curso = cursoDemoAutosFuente()
  return {
    ...curso,
    modulos: curso.modulos.map((modulo) => ({
      id: modulo.id,
      titulo: modulo.titulo,
      orden: modulo.orden,
      lecciones: modulo.lecciones.map((leccion) => proyectarLeccionPublica(leccion)),
    })),
  }
}
