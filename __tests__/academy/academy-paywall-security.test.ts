import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { mockPrismaClient } from "../setup"
import { DEMO_AUTOS_REFS_PAGOS } from "@/lib/academy/demo-autos"
import { contieneVideoRefPago } from "@/lib/academy/paywall"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { GET as getPublico } from "@/app/api/public/academy/[slug]/route"
import { GET as getPlay } from "@/app/api/academy/lecciones/[id]/play/route"

const SECRETO = "PAGO-SECRETO-NO-FILTRAR"
const PREVIEW = "https://www.youtube.com/watch?v=M7lc1UVf-VE"

function leccionFila(extra: Record<string, unknown> = {}) {
  return {
    id: 10,
    empresaId: 1,
    titulo: "Checklist pago",
    descripcion: "No sale el video",
    orden: 2,
    tipo: "video",
    videoProvider: "youtube",
    videoRef: PREVIEW,
    duracionSeg: 90,
    esPreview: false,
    fechaVivo: null,
    adjuntosJson: null,
    modulo: { curso: { id: 5, slug: "autos", empresaId: 1 } },
    ...extra,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockPrismaClient.academyCurso.findFirst.mockResolvedValue(null)
  mockPrismaClient.academyLeccion.findFirst.mockImplementation(async (args?: { where?: { id?: number; empresaId?: number } }) => {
    const where = args?.where ?? {}
    if (where.id != null && where.id !== 10) return null
    if (where.empresaId != null && where.empresaId !== 1) return null
    return leccionFila()
  })
  mockPrismaClient.academyMatricula.findFirst.mockResolvedValue(null)
})

describe("GET /api/public/academy/[slug]", () => {
  it("el demo no filtra videoRef de lecciones pagas", async () => {
    const res = await getPublico(new NextRequest("http://test.local/api/public/academy/demo-autos"), {
      params: Promise.resolve({ slug: "demo-autos" }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(contieneVideoRefPago(body, [...DEMO_AUTOS_REFS_PAGOS])).toBe(false)
    const lecciones = body.modulos.flatMap((modulo: { lecciones: { esPreview: boolean; videoRef?: string }[] }) => modulo.lecciones)
    const pagas = lecciones.filter((leccion: { esPreview: boolean }) => !leccion.esPreview)
    expect(pagas.length).toBeGreaterThan(0)
    for (const paga of pagas) expect(paga).not.toHaveProperty("videoRef")
    const preview = lecciones.find((leccion: { esPreview: boolean }) => leccion.esPreview && leccion.videoRef)
    expect(preview.videoRef).toBe("M7lc1UVf-VE")
  })

  it("un curso publicado omite el videoRef cuando esPreview es false", async () => {
    mockPrismaClient.academyCurso.findFirst.mockResolvedValue({
      id: 4,
      empresaId: 1,
      slug: "autos-reales",
      titulo: "Autos",
      subtitulo: null,
      descripcion: null,
      portadaUrl: null,
      trailerProvider: "youtube",
      trailerRef: PREVIEW,
      precioArs: 1000,
      precioUsd: 10,
      cuotasMax: 1,
      monedaDefault: "ARS",
      estado: "publicado",
      brandingJson: { nombreAcademia: "Academia", colorPrimario: "#14532d" },
      herramientaEmbebida: "tasar",
      comisionAfiliadoPct: 20,
      pixelId: null,
      modulos: [
        {
          id: 1,
          titulo: "Módulo",
          orden: 1,
          lecciones: [
            {
              id: 1,
              titulo: "Abierta",
              descripcion: null,
              orden: 1,
              tipo: "video",
              videoProvider: "youtube",
              videoRef: PREVIEW,
              duracionSeg: 60,
              esPreview: true,
              fechaVivo: null,
              adjuntosJson: null,
            },
            {
              id: 2,
              titulo: "Paga",
              descripcion: null,
              orden: 2,
              tipo: "video",
              videoProvider: "youtube",
              videoRef: SECRETO,
              duracionSeg: 60,
              esPreview: false,
              fechaVivo: null,
              adjuntosJson: [{ href: "secreto" }],
            },
          ],
        },
      ],
    })
    const res = await getPublico(new NextRequest("http://test.local/api/public/academy/autos-reales"), {
      params: Promise.resolve({ slug: "autos-reales" }),
    })
    const body = await res.json()
    expect(contieneVideoRefPago(body, [SECRETO])).toBe(false)
    const paga = body.modulos[0].lecciones[1]
    expect(paga.esPreview).toBe(false)
    expect(paga).not.toHaveProperty("videoRef")
    expect(paga).not.toHaveProperty("videoProvider")
    expect(paga).not.toHaveProperty("adjuntos")
    expect(body.modulos[0].lecciones[0].videoRef).toBe("M7lc1UVf-VE")
  })
})

describe("GET /api/academy/lecciones/[id]/play", () => {
  function play(url: string, headers?: Record<string, string>) {
    return getPlay(new NextRequest(url, { headers }), { params: Promise.resolve({ id: "10" }) })
  }

  it("sin matrícula responde 401 y no devuelve el video", async () => {
    const res = await play("http://test.local/api/academy/lecciones/10/play")
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(JSON.stringify(body)).not.toContain("M7lc1UVf-VE")
    expect(body.videoRef).toBeUndefined()
  })

  it("matrícula en mora responde 402 con link para regularizar", async () => {
    mockPrismaClient.academyMatricula.findFirst.mockResolvedValue({
      id: 8,
      empresaId: 1,
      cursoId: 5,
      estado: "pausada_mora",
      emailAlumno: "alumno@test.local",
      nombreAlumno: "Alumno",
    })
    const res = await play("http://test.local/api/academy/lecciones/10/play?token=11111111-1111-1111-1111-111111111111")
    expect(res.status).toBe(402)
    const body = await res.json()
    expect(body.error).toMatch(/Cuota pendiente/)
    expect(body.regularizarUrl).toBe("/academia/autos?regularizar=1")
    expect(body.videoRef).toBeUndefined()
  })

  it("token de otra empresa responde 404", async () => {
    mockPrismaClient.academyMatricula.findFirst.mockResolvedValue({
      id: 8,
      empresaId: 99,
      cursoId: 5,
      estado: "activa",
      emailAlumno: "otro@test.local",
      nombreAlumno: "Otro",
    })
    const res = await play("http://test.local/api/academy/lecciones/10/play?token=22222222-2222-2222-2222-222222222222")
    expect(res.status).toBe(404)
    expect(JSON.stringify(await res.json())).not.toContain("M7lc1UVf-VE")
  })

  it("JWT de otra empresa responde 404", async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      ok: true,
      auth: { userId: 3, email: "otro@test.local", rol: "vendedor", empresaId: 99 },
    } as never)
    const res = await play("http://test.local/api/academy/lecciones/10/play", { authorization: "Bearer jwt" })
    expect(res.status).toBe(404)
    expect(mockPrismaClient.academyLeccion.findFirst.mock.calls[0][0].where.empresaId).toBe(99)
  })

  it("matrícula activa puede reproducir", async () => {
    mockPrismaClient.academyMatricula.findFirst.mockResolvedValue({
      id: 8,
      empresaId: 1,
      cursoId: 5,
      estado: "activa",
      emailAlumno: "alumno@test.local",
      nombreAlumno: "Alumno",
    })
    const res = await play("http://test.local/api/academy/lecciones/10/play?token=33333333-3333-3333-3333-333333333333")
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.videoRef).toBe("M7lc1UVf-VE")
    expect(body.embedUrl).toContain("rel=0")
    expect(body.watermarkEmail).toBe("alumno@test.local")
  })
})
