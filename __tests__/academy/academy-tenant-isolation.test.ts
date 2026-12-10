import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { mockPrismaClient } from "../setup"

vi.mock("@/lib/auth/empresa-guard", () => ({
  getAuthContext: vi.fn(),
  whereEmpresa: (empresaId: number, extra: Record<string, unknown> = {}) => ({ ...extra, empresaId }),
}))

import { getAuthContext } from "@/lib/auth/empresa-guard"
import { GET as listar, POST as crear } from "@/app/api/academy/cursos/route"
import { GET as obtener, DELETE as borrar } from "@/app/api/academy/cursos/[id]/route"
import { POST as alta, PATCH as patchMatricula } from "@/app/api/academy/matriculas/route"

function auth(rol = "administrador", empresaId = 7) {
  vi.mocked(getAuthContext).mockResolvedValue({
    ok: true,
    auth: { userId: 1, email: "dueno@test.local", rol, empresaId },
  } as never)
}

function json(url: string, method: string, body?: unknown) {
  return new NextRequest(`http://test.local${url}`, {
    method,
    headers: { "Content-Type": "application/json", authorization: "Bearer jwt" },
    body: body ? JSON.stringify(body) : undefined,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  auth()
})

describe("CRUD de cursos aislado por empresa", () => {
  it("lista solo la empresa de la sesión", async () => {
    mockPrismaClient.academyCurso.findMany.mockResolvedValue([])
    const res = await listar(json("/api/academy/cursos", "GET"))
    expect(res.status).toBe(200)
    expect(mockPrismaClient.academyCurso.findMany.mock.calls[0][0].where).toEqual({ empresaId: 7 })
  })

  it("un curso de otra empresa responde 404 y no se borra", async () => {
    mockPrismaClient.academyCurso.findFirst.mockResolvedValue(null)
    const params = { params: Promise.resolve({ id: "15" }) }
    const get = await obtener(json("/api/academy/cursos/15", "GET"), params)
    const del = await borrar(json("/api/academy/cursos/15", "DELETE"), params)
    expect(get.status).toBe(404)
    expect(del.status).toBe(404)
    expect(mockPrismaClient.academyCurso.findFirst.mock.calls[0][0].where).toEqual({ id: 15, empresaId: 7 })
    expect(mockPrismaClient.academyCurso.delete).not.toHaveBeenCalled()
    expect(mockPrismaClient.academyCurso.update).not.toHaveBeenCalled()
  })

  it("el alta queda en la empresa de la sesión", async () => {
    mockPrismaClient.academyCurso.create.mockResolvedValue({ id: 1, empresaId: 7, slug: "mi-curso" })
    const res = await crear(
      json("/api/academy/cursos", "POST", { slug: "mi-curso", titulo: "Mi curso", precioArs: 1000 }),
    )
    expect(res.status).toBe(201)
    expect(mockPrismaClient.academyCurso.create.mock.calls[0][0].data.empresaId).toBe(7)
  })

  it("un vendedor no puede crear cursos", async () => {
    auth("vendedor")
    const res = await crear(json("/api/academy/cursos", "POST", { slug: "mi-curso", titulo: "Mi curso" }))
    expect(res.status).toBe(403)
    expect(mockPrismaClient.academyCurso.create).not.toHaveBeenCalled()
  })
})

describe("matrículas y pausa por mora", () => {
  it("alta sobre un curso de otra empresa responde 404", async () => {
    mockPrismaClient.academyCurso.findFirst.mockResolvedValue(null)
    const res = await alta(
      json("/api/academy/matriculas", "POST", {
        cursoId: 15,
        nombreAlumno: "Alumno",
        emailAlumno: "alumno@test.local",
      }),
    )
    expect(res.status).toBe(404)
    expect(mockPrismaClient.academyCurso.findFirst.mock.calls[0][0].where).toEqual({ id: 15, empresaId: 7 })
    expect(mockPrismaClient.academyMatricula.create).not.toHaveBeenCalled()
  })

  it("pausar una matrícula de otra empresa responde 404 y no actualiza", async () => {
    mockPrismaClient.academyMatricula.findFirst.mockResolvedValue(null)
    const res = await patchMatricula(
      json("/api/academy/matriculas", "PATCH", { id: 44, estado: "pausada_mora" }),
    )
    expect(res.status).toBe(404)
    expect(mockPrismaClient.academyMatricula.findFirst.mock.calls[0][0].where).toEqual({ id: 44, empresaId: 7 })
    expect(mockPrismaClient.academyMatricula.update).not.toHaveBeenCalled()
  })

  it("la matrícula propia se puede pausar por mora", async () => {
    mockPrismaClient.academyMatricula.findFirst.mockResolvedValue({ id: 44, empresaId: 7, estado: "activa" })
    mockPrismaClient.academyMatricula.update.mockResolvedValue({ id: 44, estado: "pausada_mora" })
    const res = await patchMatricula(
      json("/api/academy/matriculas", "PATCH", { id: 44, estado: "pausada_mora" }),
    )
    expect(res.status).toBe(200)
    expect(mockPrismaClient.academyMatricula.update).toHaveBeenCalledWith({
      where: { id: 44 },
      data: { estado: "pausada_mora", cuotasPagas: undefined, referidoCodigo: undefined },
    })
  })
})
