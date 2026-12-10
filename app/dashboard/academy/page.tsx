"use client"

import { useCallback, useEffect, useState } from "react"
import { authFetch } from "@/lib/stores"
import { PageHeader, PageShell } from "@/components/layout"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

type Curso = {
  id: number
  slug: string
  titulo: string
  estado: string
  precioArs: string | number
  precioUsd: string | number
  comisionAfiliadoPct: string | number
  herramientaEmbebida: string
  brandingJson?: { colorPrimario?: string; nombreAcademia?: string; logoUrl?: string | null; customDomain?: string | null } | null
  modulos?: { id: number; titulo: string; lecciones: { id: number; titulo: string; esPreview: boolean; videoProvider: string | null }[] }[]
}

type Matricula = {
  id: number
  nombreAlumno: string
  emailAlumno: string
  estado: string
  cuotasPagas: number
  cuotasTotales: number
  referidoCodigo: string | null
  curso: { titulo: string }
}

type Resumen = {
  alumnosActivos: number
  facturacionCobrada: number
  enMora: number
  topAfiliados: { codigo: string; alumnos: number; comision: number }[]
}

const HERRAMIENTAS = [
  { id: "ninguna", label: "Ninguna" },
  { id: "tasar", label: "Tasador de autos" },
  { id: "calcular-precio", label: "Calculadora de precio" },
] as const

export default function AcademyDashboardPage() {
  const [cursos, setCursos] = useState<Curso[]>([])
  const [curso, setCurso] = useState<Curso | null>(null)
  const [alumnos, setAlumnos] = useState<Matricula[]>([])
  const [resumen, setResumen] = useState<Resumen | null>(null)
  const [aviso, setAviso] = useState("")
  const [titulo, setTitulo] = useState("")
  const [slug, setSlug] = useState("")
  const [modulo, setModulo] = useState("")
  const [clase, setClase] = useState("")
  const [link, setLink] = useState("")
  const [preview, setPreview] = useState(false)
  const [nombreAcademia, setNombreAcademia] = useState("")
  const [color, setColor] = useState("#14532d")

  const recargar = useCallback(async () => {
    const [cursosRes, alumnosRes, resumenRes] = await Promise.all([
      authFetch("/api/academy/cursos"),
      authFetch("/api/academy/matriculas"),
      authFetch("/api/academy/resumen"),
    ])
    if (cursosRes.ok) setCursos(await cursosRes.json())
    if (alumnosRes.ok) setAlumnos(await alumnosRes.json())
    if (resumenRes.ok) setResumen(await resumenRes.json())
  }, [])

  useEffect(() => {
    void recargar()
  }, [recargar])

  async function abrir(id: number) {
    const res = await authFetch(`/api/academy/cursos/${id}`)
    if (!res.ok) return
    const data = await res.json()
    setCurso(data)
    setNombreAcademia(data.brandingJson?.nombreAcademia ?? data.titulo)
    setColor(data.brandingJson?.colorPrimario ?? "#14532d")
  }

  async function crearCurso() {
    setAviso("")
    const res = await authFetch("/api/academy/cursos", {
      method: "POST",
      body: JSON.stringify({ titulo, slug, estado: "borrador" }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      setAviso(body.error ?? "No se pudo crear")
      return
    }
    setTitulo("")
    setSlug("")
    await recargar()
    await abrir(body.id)
  }

  async function guardarCurso(parcial: Record<string, unknown>) {
    if (!curso) return
    const res = await authFetch(`/api/academy/cursos/${curso.id}`, {
      method: "PATCH",
      body: JSON.stringify(parcial),
    })
    if (!res.ok) {
      setAviso("No se pudo guardar")
      return
    }
    await abrir(curso.id)
  }

  async function agregarModulo() {
    if (!curso || !modulo.trim()) return
    await authFetch(`/api/academy/cursos/${curso.id}/modulos`, {
      method: "POST",
      body: JSON.stringify({ titulo: modulo }),
    })
    setModulo("")
    await abrir(curso.id)
  }

  async function agregarClase() {
    if (!curso || !clase.trim()) return
    const moduloId = curso.modulos?.[0]?.id
    if (!moduloId) {
      setAviso("Primero creá un módulo")
      return
    }
    const upload = await authFetch("/api/academy/videos/upload-url", {
      method: "POST",
      body: JSON.stringify({ provider: "youtube" }),
    })
    const plan = await upload.json().catch(() => ({}))
    await authFetch(`/api/academy/cursos/${curso.id}/lecciones`, {
      method: "POST",
      body: JSON.stringify({
        moduloId,
        titulo: clase,
        videoRef: link || undefined,
        esPreview: preview,
        tipo: "video",
      }),
    })
    setAviso(plan.mensaje ?? "")
    setClase("")
    setLink("")
    await abrir(curso.id)
  }

  async function cambiarEstadoAlumno(alumno: Matricula, estado: string) {
    await authFetch("/api/academy/matriculas", {
      method: "PATCH",
      body: JSON.stringify({ id: alumno.id, estado }),
    })
    await recargar()
  }

  const origen = typeof window === "undefined" ? "" : window.location.origin
  const landing = curso ? `${origen}/academia/${curso.slug}` : ""
  const afiliado = curso ? `${landing}?ref=setter` : ""

  return (
    <PageShell>
      <PageHeader title="Claver Academy" description="Cursos, vivos y afiliados. Hoy el video sale USD 0 con YouTube, Vimeo o Loom." />
      <Tabs defaultValue="cursos">
        <TabsList>
          <TabsTrigger value="cursos">Mis Cursos</TabsTrigger>
          <TabsTrigger value="alumnos">Alumnos y Cuotas</TabsTrigger>
          <TabsTrigger value="afiliados">Afiliados / Setters</TabsTrigger>
          <TabsTrigger value="marca">Dominio y Branding</TabsTrigger>
        </TabsList>

        <TabsContent value="cursos" className="space-y-4">
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault()
              void crearCurso()
            }}
          >
            <Input placeholder="Título" value={titulo} onChange={(event) => setTitulo(event.target.value)} required />
            <Input placeholder="slug-publico" value={slug} onChange={(event) => setSlug(event.target.value)} required />
            <Button type="submit">Crear curso</Button>
          </form>
          {aviso ? <p className="text-sm text-muted-foreground">{aviso}</p> : null}
          <ul className="divide-y rounded-xl border">
            {cursos.map((item) => (
              <li key={item.id}>
                <button type="button" className="flex w-full items-center justify-between px-4 py-3 text-left text-sm" onClick={() => void abrir(item.id)}>
                  <span>{item.titulo}</span>
                  <span className="text-muted-foreground">{item.estado}</span>
                </button>
              </li>
            ))}
          </ul>
          {curso ? (
            <section className="space-y-3 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">{curso.titulo}</h2>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => void guardarCurso({ estado: curso.estado === "publicado" ? "borrador" : "publicado" })}>
                    {curso.estado === "publicado" ? "Pasar a borrador" : "Publicar"}
                  </Button>
                  <a className="inline-flex h-9 items-center rounded-md border px-3 text-sm" href={landing} target="_blank" rel="noreferrer">Ver mi landing</a>
                </div>
              </div>
              <label className="block text-xs text-muted-foreground">
                Herramienta incluida
                <select
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={curso.herramientaEmbebida}
                  onChange={(event) => void guardarCurso({ herramientaEmbebida: event.target.value })}
                >
                  {HERRAMIENTAS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <label className="block text-xs text-muted-foreground">
                Comisión afiliado %
                <Input
                  type="number"
                  defaultValue={Number(curso.comisionAfiliadoPct)}
                  onBlur={(event) => void guardarCurso({ comisionAfiliadoPct: Number(event.target.value) })}
                />
              </label>
              <div className="flex gap-2">
                <Input placeholder="Nuevo módulo" value={modulo} onChange={(event) => setModulo(event.target.value)} />
                <Button type="button" variant="outline" onClick={() => void agregarModulo()}>Agregar</Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Input placeholder="Título de la clase" value={clase} onChange={(event) => setClase(event.target.value)} />
                <Input placeholder="Link YouTube oculto, Vimeo, Loom o vivo" value={link} onChange={(event) => setLink(event.target.value)} />
                <Button type="button" onClick={() => void agregarClase()}>Agregar clase</Button>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={preview} onChange={(event) => setPreview(event.target.checked)} />
                Es preview gratis
              </label>
              <p className="text-xs font-medium text-emerald-700">Costo USD 0 con YouTube, Vimeo, Loom, Meet o Zoom. Bunny y Cloudflare solo si ya están configurados.</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void navigator.clipboard.writeText(afiliado)}
              >
                Copiar link de afiliado
              </Button>
              <ul className="text-sm">
                {curso.modulos?.map((item) => (
                  <li key={item.id} className="mt-2">
                    <p className="font-medium">{item.titulo}</p>
                    <ul className="text-muted-foreground">
                      {item.lecciones.map((leccion) => (
                        <li key={leccion.id}>{leccion.titulo}{leccion.esPreview ? " · preview" : ""}{leccion.videoProvider ? ` · ${leccion.videoProvider}` : ""}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </TabsContent>

        <TabsContent value="alumnos">
          <ul className="divide-y rounded-xl border">
            {alumnos.map((alumno) => (
              <li key={alumno.id} className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{alumno.nombreAlumno}</p>
                  <p className="text-muted-foreground">{alumno.emailAlumno} · {alumno.curso.titulo} · {alumno.cuotasPagas}/{alumno.cuotasTotales}</p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => void cambiarEstadoAlumno(alumno, "pausada_mora")}>Pausar por mora</Button>
                  <Button type="button" variant="outline" onClick={() => void cambiarEstadoAlumno(alumno, "activa")}>Reactivar</Button>
                </div>
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="afiliados" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Alumnos activos</p><p className="text-2xl font-semibold">{resumen?.alumnosActivos ?? 0}</p></article>
            <article className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Cobrado</p><p className="text-2xl font-semibold">{resumen?.facturacionCobrada ?? 0}</p></article>
            <article className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">En mora</p><p className="text-2xl font-semibold">{resumen?.enMora ?? 0}</p></article>
          </div>
          <ul className="divide-y rounded-xl border text-sm">
            {(resumen?.topAfiliados ?? []).map((item) => (
              <li key={item.codigo} className="flex justify-between px-4 py-3">
                <span>{item.codigo} · {item.alumnos} alumnos</span>
                <span>comisión {item.comision}</span>
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="marca" className="max-w-lg space-y-3">
          {curso ? (
            <>
              <Input placeholder="Nombre de la academia" value={nombreAcademia} onChange={(event) => setNombreAcademia(event.target.value)} />
              <Input placeholder="#14532d" value={color} onChange={(event) => setColor(event.target.value)} />
              <Button
                type="button"
                onClick={() => void guardarCurso({ brandingJson: { ...(curso.brandingJson ?? {}), nombreAcademia, colorPrimario: color } })}
              >
                Guardar marca
              </Button>
              <p className="text-sm text-muted-foreground">La landing usa esta marca y no el menú del ERP. El dominio propio queda guardado para cuando haya DNS.</p>
            </>
          ) : <p className="text-sm text-muted-foreground">Elegí un curso en Mis Cursos.</p>}
        </TabsContent>
      </Tabs>
    </PageShell>
  )
}
