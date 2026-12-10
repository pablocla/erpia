"use client"

import { useEffect, useState } from "react"

const POSICIONES = [
  "left-3 top-3",
  "right-3 top-3",
  "bottom-14 left-6",
  "bottom-14 right-6",
] as const

type Props = {
  titulo: string
  embedUrl?: string | null
  joinUrl?: string | null
  fechaVivo?: string | null
  email: string
}

function cuentaRegresiva(iso: string | null | undefined, ahora: number): string | null {
  if (!iso) return null
  const destino = new Date(iso).getTime()
  if (Number.isNaN(destino) || destino <= ahora) return null
  const segundos = Math.floor((destino - ahora) / 1000)
  const horas = Math.floor(segundos / 3600)
  const minutos = Math.floor((segundos % 3600) / 60)
  return `${horas} h ${minutos} min`
}

export function AcademyVideoPlayer({ titulo, embedUrl, joinUrl, fechaVivo, email }: Props) {
  const [slot, setSlot] = useState(0)
  const [ahora, setAhora] = useState(() => Date.now())

  useEffect(() => {
    const mover = window.setInterval(() => setSlot((value) => (value + 1) % POSICIONES.length), 15_000)
    const reloj = window.setInterval(() => setAhora(Date.now()), 30_000)
    return () => {
      window.clearInterval(mover)
      window.clearInterval(reloj)
    }
  }, [])

  const falta = cuentaRegresiva(fechaVivo, ahora)

  return (
    <div className="overflow-hidden rounded-2xl border border-black/10 bg-black text-white">
      <div className="relative aspect-video">
        {embedUrl ? (
          <iframe
            title={titulo}
            src={embedUrl}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-sm text-white/70">{falta ? `Empieza en ${falta}` : "Clase en vivo"}</p>
            {joinUrl ? (
              <a
                href={joinUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black"
              >
                Entrar al vivo
              </a>
            ) : (
              <p className="text-sm">Esta clase no tiene video todavía.</p>
            )}
          </div>
        )}
        <p
          className={`pointer-events-none absolute ${POSICIONES[slot]} max-w-[70%] truncate rounded bg-black/55 px-2 py-1 text-[11px] text-white/90`}
        >
          {email}
        </p>
      </div>
    </div>
  )
}
