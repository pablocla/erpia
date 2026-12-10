"use client"

import { useEffect, useState, type FormEvent } from "react"
import { useParams } from "next/navigation"

type Leccion = {
  id: number
  titulo: string
  duracionSeg: number | null
  esPreview: boolean
  tipo: string
  videoRef?: string
  embedUrl?: string | null
}

type CursoPublico = {
  titulo: string
  subtitulo: string | null
  descripcion: string | null
  precioArs: number
  precioUsd: number
  cuotasMax: number
  trailerEmbedUrl: string | null
  herramientaEmbebida: string
  comisionAfiliadoPct: number
  branding: { logoUrl: string | null; colorPrimario: string; nombreAcademia: string }
  modulos: { id: number; titulo: string; lecciones: Leccion[] }[]
}

const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })
const dolares = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })

function minutos(segundos: number | null): string {
  if (!segundos) return ""
  return `${Math.max(1, Math.round(segundos / 60))} min`
}

export default function AcademiaLandingPage() {
  const params = useParams<{ slug: string }>()
  const slug = params.slug
  const [curso, setCurso] = useState<CursoPublico | null>(null)
  const [error, setError] = useState("")
  const [ref, setRef] = useState("")
  const [moneda, setMoneda] = useState<"ARS" | "USD">("ARS")
  const [nombre, setNombre] = useState("")
  const [email, setEmail] = useState("")
  const [telefono, setTelefono] = useState("")
  const [cuotas, setCuotas] = useState(1)
  const [aviso, setAviso] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [abierta, setAbierta] = useState<number | null>(null)

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    setRef(query.get("ref") ?? "")
    void fetch(`/api/public/academy/${slug}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("No encontramos este curso")
        setCurso(await res.json())
      })
      .catch((err: Error) => setError(err.message))
  }, [slug])

  async function pagar(event: FormEvent) {
    event.preventDefault()
    setEnviando(true)
    setAviso("")
    const res = await fetch(`/api/public/academy/${slug}/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre, email, telefono, moneda, cuotas, referidoCodigo: ref || undefined }),
    })
    const body = await res.json().catch(() => ({}))
    setEnviando(false)
    if (!res.ok) {
      setAviso(body.error ?? "No se pudo iniciar el pago")
      return
    }
    if (body.checkoutUrl) {
      window.location.href = body.checkoutUrl
      return
    }
    setAviso("Ya tenías un checkout abierto. Si no ves el pago, revisá tu mail.")
  }

  if (error) {
    return <main className="grid min-h-screen place-items-center px-6 text-sm">{error}</main>
  }
  if (!curso) {
    return <main className="grid min-h-screen place-items-center text-sm text-neutral-500">Cargando la academia…</main>
  }

  const color = curso.branding.colorPrimario || "#14532d"
  const precio = moneda === "ARS" ? pesos.format(curso.precioArs) : dolares.format(curso.precioUsd)
  const herramienta = curso.herramientaEmbebida === "tasar"
    ? "Incluye el tasador de autos"
    : curso.herramientaEmbebida === "calcular-precio"
      ? "Incluye la calculadora de precio"
      : null

  return (
    <main className="min-h-screen bg-[#f7f6f3] text-neutral-900" style={{ ["--academy" as string]: color }}>
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5">
        <div className="flex items-center gap-3">
          {curso.branding.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={curso.branding.logoUrl} alt="" className="h-9 w-9 rounded-full object-cover" />
          ) : (
            <span className="grid h-9 w-9 place-items-center rounded-full text-sm font-semibold text-white" style={{ background: color }}>
              {curso.branding.nombreAcademia.slice(0, 1)}
            </span>
          )}
          <p className="text-sm font-semibold">{curso.branding.nombreAcademia}</p>
        </div>
        <a href="#inscripcion" className="rounded-full px-4 py-2 text-sm font-semibold text-white" style={{ background: color }}>
          Inscribirme
        </a>
      </header>

      <section className="mx-auto grid max-w-5xl gap-8 px-4 pb-16 md:grid-cols-[1.3fr_0.7fr]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em]" style={{ color }}>Curso</p>
          <h1 className="mt-2 font-serif text-4xl leading-tight md:text-5xl">{curso.titulo}</h1>
          {curso.subtitulo ? <p className="mt-3 max-w-xl text-lg text-neutral-600">{curso.subtitulo}</p> : null}
          {curso.trailerEmbedUrl ? (
            <div className="mt-6 overflow-hidden rounded-2xl border border-black/10 bg-black">
              <iframe title="Trailer" src={curso.trailerEmbedUrl} className="aspect-video w-full" allowFullScreen />
            </div>
          ) : null}
          {curso.descripcion ? <p className="mt-6 max-w-2xl text-sm leading-6 text-neutral-700">{curso.descripcion}</p> : null}
          {herramienta ? <p className="mt-4 text-sm font-medium">{herramienta}</p> : null}

          <div className="mt-8 space-y-3">
            {curso.modulos.map((modulo) => (
              <section key={modulo.id} className="rounded-2xl border border-black/10 bg-white">
                <button
                  type="button"
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold"
                  onClick={() => setAbierta(abierta === modulo.id ? null : modulo.id)}
                >
                  {modulo.titulo}
                  <span className="text-neutral-400">{modulo.lecciones.length}</span>
                </button>
                {abierta === modulo.id ? (
                  <ul className="border-t border-black/5 px-4 py-2">
                    {modulo.lecciones.map((leccion) => (
                      <li key={leccion.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span>{leccion.titulo}</span>
                        <span className="shrink-0 text-xs text-neutral-500">
                          {leccion.esPreview ? "Preview gratis" : "Incluida en el curso"}
                          {leccion.duracionSeg ? ` · ${minutos(leccion.duracionSeg)}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>
        </div>

        <aside id="inscripcion" className="h-fit rounded-3xl border border-black/10 bg-white p-5 shadow-sm md:sticky md:top-6">
          <p className="text-3xl font-semibold">{precio}</p>
          <div className="mt-3 flex gap-2 text-xs">
            {(["ARS", "USD"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMoneda(item)}
                className="rounded-full border px-3 py-1"
                style={moneda === item ? { background: color, color: "white", borderColor: color } : undefined}
              >
                {item}
              </button>
            ))}
          </div>
          {curso.cuotasMax > 1 ? (
            <label className="mt-4 block text-xs text-neutral-500">
              Cuotas
              <input
                type="number"
                min={1}
                max={curso.cuotasMax}
                value={cuotas}
                onChange={(event) => setCuotas(Number(event.target.value))}
                className="mt-1 w-full rounded-xl border border-black/10 px-3 py-2 text-sm text-neutral-900"
              />
            </label>
          ) : null}
          <form onSubmit={pagar} className="mt-4 space-y-2">
            <input required placeholder="Nombre" value={nombre} onChange={(event) => setNombre(event.target.value)} className="w-full rounded-xl border border-black/10 px-3 py-2 text-sm" />
            <input required type="email" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-xl border border-black/10 px-3 py-2 text-sm" />
            <input placeholder="Teléfono" value={telefono} onChange={(event) => setTelefono(event.target.value)} className="w-full rounded-xl border border-black/10 px-3 py-2 text-sm" />
            {ref ? <p className="text-xs text-neutral-500">Te anotó el afiliado {ref}</p> : null}
            <button type="submit" disabled={enviando} className="w-full rounded-full py-3 text-sm font-semibold text-white disabled:opacity-60" style={{ background: color }}>
              {enviando ? "Abriendo el pago…" : "Quiero el curso"}
            </button>
          </form>
          {aviso ? <p className="mt-3 text-sm text-neutral-600">{aviso}</p> : null}
          <p className="mt-4 text-[11px] text-neutral-400">Comisión de afiliados {curso.comisionAfiliadoPct}%</p>
        </aside>
      </section>
      <footer className="border-t border-black/5 py-6 text-center text-[11px] text-neutral-400">Powered by Claver Academy</footer>
    </main>
  )
}
