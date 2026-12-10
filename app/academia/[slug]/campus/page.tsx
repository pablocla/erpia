"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { AcademyVideoPlayer } from "@/components/academy/academy-video-player"

type Leccion = {
  id: number
  titulo: string
  tipo: string
  esPreview: boolean
  completada?: boolean
  fechaVivo?: string | null
  embedUrl?: string | null
  joinUrl?: string | null
  videoRef?: string | null
  videoProvider?: string | null
}

type Campus = {
  titulo: string
  herramientaEmbebida: string
  progresoPct: number
  alumno: { nombre: string; email: string }
  branding: { colorPrimario?: string; nombreAcademia?: string } | null
  modulos: { id: number; titulo: string; lecciones: Leccion[] }[]
}

export default function CampusPage() {
  const params = useParams<{ slug: string }>()
  const [token, setToken] = useState("")
  const [campus, setCampus] = useState<Campus | null>(null)
  const [estado, setEstado] = useState<"carga" | "listo" | "mora" | "acceso">("carga")
  const [mensaje, setMensaje] = useState("")
  const [regularizar, setRegularizar] = useState("")
  const [activa, setActiva] = useState<Leccion | null>(null)
  const [tab, setTab] = useState<"clase" | "herramienta">("clase")

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const acceso = query.get("token") ?? ""
    setToken(acceso)
    const url = `/api/academy/player/${params.slug}${acceso ? `?token=${encodeURIComponent(acceso)}` : ""}`
    void fetch(url).then(async (res) => {
      const body = await res.json().catch(() => ({}))
      if (res.status === 402) {
        setEstado("mora")
        setMensaje(body.error ?? "Cuota pendiente")
        setRegularizar(body.regularizarUrl ?? `/academia/${params.slug}?regularizar=1`)
        return
      }
      if (!res.ok) {
        setEstado("acceso")
        setMensaje(body.error ?? "No pudimos abrir el campus")
        return
      }
      setCampus(body)
      const primera = body.modulos?.[0]?.lecciones?.[0] ?? null
      setActiva(primera)
      setEstado("listo")
    })
  }, [params.slug])

  async function reproducir(leccion: Leccion) {
    setActiva(leccion)
    setTab("clase")
    const query = token ? `?token=${encodeURIComponent(token)}` : ""
    const res = await fetch(`/api/academy/lecciones/${leccion.id}/play${query}`)
    if (res.status === 402) {
      const body = await res.json().catch(() => ({}))
      setEstado("mora")
      setMensaje(body.error ?? "Cuota pendiente")
      setRegularizar(body.regularizarUrl ?? "")
      return
    }
    if (!res.ok) return
    const play = await res.json()
    setActiva({ ...leccion, embedUrl: play.embedUrl, joinUrl: play.joinUrl, fechaVivo: play.fechaVivo })
    if (token) {
      void fetch("/api/academy/progreso", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-academy-token": token },
        body: JSON.stringify({ leccionId: leccion.id, segundosVistos: 1, token }),
      })
    }
  }

  if (estado === "mora") {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f7f6f3] px-6">
        <section className="max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">Cuota pendiente</p>
          <h1 className="mt-2 font-serif text-3xl">Regularizá tu pago para retomar el acceso</h1>
          <p className="mt-3 text-sm text-neutral-600">{mensaje}</p>
          {regularizar ? (
            <a href={regularizar} className="mt-6 inline-block rounded-full bg-neutral-900 px-4 py-2 text-sm text-white">
              Pagar la cuota
            </a>
          ) : null}
        </section>
      </main>
    )
  }

  if (estado !== "listo" || !campus) {
    return (
      <main className="grid min-h-screen place-items-center px-6 text-center text-sm text-neutral-600">
        {estado === "carga" ? "Abriendo el campus…" : mensaje}
      </main>
    )
  }

  const color = campus.branding?.colorPrimario || "#14532d"
  const herramienta = campus.herramientaEmbebida === "tasar"
    ? "/tasar"
    : campus.herramientaEmbebida === "calcular-precio"
      ? "/calcular-precio"
      : null

  return (
    <main className="min-h-screen bg-[#f7f6f3] text-neutral-900 md:grid md:grid-cols-[280px_1fr]">
      <aside className="border-b border-black/10 bg-white md:min-h-screen md:border-b-0 md:border-r">
        <div className="px-4 py-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color }}>{campus.branding?.nombreAcademia ?? "Campus"}</p>
          <h1 className="mt-1 text-lg font-semibold leading-snug">{campus.titulo}</h1>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-neutral-100">
            <div className="h-full" style={{ width: `${campus.progresoPct}%`, background: color }} />
          </div>
          <p className="mt-1 text-xs text-neutral-500">{campus.progresoPct}% completado</p>
        </div>
        <nav className="space-y-4 px-3 pb-6">
          {campus.modulos.map((modulo) => (
            <div key={modulo.id}>
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">{modulo.titulo}</p>
              <ul className="mt-1">
                {modulo.lecciones.map((leccion) => (
                  <li key={leccion.id}>
                    <button
                      type="button"
                      onClick={() => void reproducir(leccion)}
                      className="w-full rounded-xl px-2 py-2 text-left text-sm hover:bg-neutral-50"
                    >
                      {leccion.titulo}
                      {leccion.completada ? <span className="ml-2 text-[10px] text-neutral-400">vista</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      <section className="px-4 py-5 md:px-8">
        <div className="mb-4 flex gap-2 text-sm">
          <button type="button" onClick={() => setTab("clase")} className="rounded-full border px-3 py-1" style={tab === "clase" ? { background: color, color: "white" } : undefined}>Clase</button>
          {herramienta ? (
            <button type="button" onClick={() => setTab("herramienta")} className="rounded-full border px-3 py-1" style={tab === "herramienta" ? { background: color, color: "white" } : undefined}>Herramienta</button>
          ) : null}
        </div>
        {tab === "herramienta" && herramienta ? (
          <iframe title="Herramienta del curso" src={herramienta} className="h-[70vh] w-full rounded-2xl border border-black/10 bg-white" />
        ) : activa ? (
          <AcademyVideoPlayer
            titulo={activa.titulo}
            embedUrl={activa.embedUrl}
            joinUrl={activa.joinUrl}
            fechaVivo={activa.fechaVivo}
            email={campus.alumno.email}
          />
        ) : null}
        {activa ? <h2 className="mt-4 font-serif text-2xl">{activa.titulo}</h2> : null}
      </section>
    </main>
  )
}
