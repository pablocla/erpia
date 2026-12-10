"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Send,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import {
  INTAKE_BOT_OPEN_EVENT,
  QUICK_TOPICS,
  isPublicIntakeBotPath,
  resolveIntakeBotReply,
  type IntakeBotLink,
} from "@/lib/marketing/intake-bot-engine"
import {
  VENTAS_CONSULTA_TIPO_LABELS,
  type VentasConsultaTipo,
} from "@/lib/comercial/ventas-consulta-catalog"
import { buildClaverWhatsappUrl } from "@/lib/brand"

interface BotMessage {
  id: string
  role: "bot" | "user"
  text: string
  links?: IntakeBotLink[]
}

function buildWhatsappUrl(message: string): string {
  return buildClaverWhatsappUrl(message)
}

export function PublicIntakeBot() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<BotMessage[]>([
    {
      id: "welcome",
      role: "bot",
      text: "Hola 👋 Soy el asistente de Claver. Elegí una opción rápida, preguntame lo que necesites o dejá tu consulta para que te responda nuestro equipo.",
    },
  ])
  const [inputText, setInputText] = useState("")
  const [showCaptureForm, setShowCaptureForm] = useState(false)
  const [submittedLeadId, setSubmittedLeadId] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState("")

  const [form, setForm] = useState({
    nombre: "",
    email: "",
    telefono: "",
    negocio: "",
    rubro: "",
    tipo: "contacto" as VentasConsultaTipo,
    mensaje: "",
    website: "",
  })

  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener(INTAKE_BOT_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(INTAKE_BOT_OPEN_EVENT, onOpen)
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, showCaptureForm, submittedLeadId, open])

  if (!isPublicIntakeBotPath(pathname)) return null

  function handleAsk(raw: string) {
    const text = raw.trim()
    if (!text) return

    const userMsg: BotMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text,
    }
    const resolved = resolveIntakeBotReply(text)
    const botMsg: BotMessage = {
      id: `b-${Date.now() + 1}`,
      role: "bot",
      text: resolved.reply,
      links: resolved.links,
    }

    setMessages((prev) => [...prev, userMsg, botMsg])
    setInputText("")
    setSubmittedLeadId(null)

    setForm((prev) => ({
      ...prev,
      tipo: resolved.suggestedTipo,
      rubro: resolved.suggestedRubro ?? prev.rubro,
      mensaje: prev.mensaje ? `${prev.mensaje}\n• ${text}` : text,
    }))

    if (resolved.openCaptureForm) {
      setShowCaptureForm(true)
    }
  }

  async function handleSubmitLead(e: React.FormEvent) {
    e.preventDefault()
    setFormError("")

    if (!form.nombre.trim() || !form.email.trim()) {
      setFormError("Completá tu nombre y email para poder responderte.")
      return
    }

    const userHistory = messages
      .filter((m) => m.role === "user")
      .map((m) => `- ${m.text}`)
      .join("\n")

    const fullMessage = [
      userHistory ? `Preguntas previas en el chat:\n${userHistory}` : null,
      form.mensaje.trim() ? `Consulta:\n${form.mensaje.trim()}` : null,
    ]
      .filter(Boolean)
      .join("\n\n")

    setSubmitting(true)
    try {
      const res = await fetch("/api/comercial/consultas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: form.nombre.trim(),
          email: form.email.trim(),
          telefono: form.telefono.trim() || undefined,
          negocio: form.negocio.trim() || undefined,
          rubro: form.rubro.trim() || undefined,
          tipo: form.tipo,
          pagina: pathname || "/",
          mensaje: fullMessage || "Consulta ingresada desde el bot web",
          website: form.website,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setFormError(data.error ?? "No se pudo enviar tu consulta. Intentá de nuevo.")
        return
      }

      const leadId = Number(data?.lead?.id) || Date.now()
      setSubmittedLeadId(leadId)
      setShowCaptureForm(false)
      setMessages((prev) => [
        ...prev,
        {
          id: `b-confirm-${leadId}`,
          role: "bot",
          text: `Listo ${form.nombre.trim()}. Registramos tu consulta (#${leadId}) y la derivamos directo a nuestro equipo para responderte por email o WhatsApp.`,
          links: [
            { label: "Probar una demo en vivo", href: "/demo" },
            { label: "Crear cuenta 14 días gratis", href: "/login/register?activar=pos.core" },
          ],
        },
      ])
      setForm((prev) => ({ ...prev, mensaje: "", website: "" }))
    } catch {
      setFormError("Error de conexión al enviar la consulta.")
    } finally {
      setSubmitting(false)
    }
  }

  const waUrl = buildWhatsappUrl(
    `Hola Claver, envié la consulta #${submittedLeadId ?? ""} desde ${pathname || "/"}.`,
  )

  return (
    <>
      {!open && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2 sm:bottom-5 sm:right-5">
          <a
            href={buildWhatsappUrl(
              `Hola! Estoy viendo Claver (${pathname || "/"}) y quiero atención personalizada.`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            data-track="WhatsApp flotante"
            aria-label="Hablar por WhatsApp con Claver"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-emerald-600 px-4 text-xs sm:text-sm font-semibold text-white shadow-lg hover:bg-emerald-500 transition"
          >
            <MessageCircle className="h-4 w-4 shrink-0" aria-hidden />
            <span>WhatsApp directo</span>
          </a>
          <Button
            type="button"
            onClick={() => setOpen(true)}
            className="h-11 gap-2 rounded-full bg-primary px-4 text-xs sm:text-sm font-semibold text-primary-foreground shadow-lg hover:bg-primary/90"
            aria-label="Abrir asistente de consultas"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            <MessageSquare className="h-4 w-4" aria-hidden />
            <span>¿Consultas? Chateá acá</span>
          </Button>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-[var(--card)] text-[var(--foreground)] shadow-2xl border border-[var(--border)] sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[560px] sm:w-[390px] sm:rounded-2xl overflow-hidden"
          role="dialog"
          aria-label="Asistente comercial Claver"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--background)] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Bot className="h-4 w-4" aria-hidden />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-tight truncate">Asistente Claver</p>
                <p className="text-[11px] text-[var(--muted-foreground)] flex items-center gap-1.5 truncate">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Respuestas al instante · Canal directo
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg"
              onClick={() => setOpen(false)}
              aria-label="Cerrar asistente"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Conversación + formulario de derivación */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 text-sm">
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "flex flex-col gap-1.5",
                  m.role === "user" ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-line",
                    m.role === "user"
                      ? "bg-primary text-primary-foreground rounded-br-sm"
                      : "border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] rounded-bl-sm",
                  )}
                >
                  {m.text}
                </div>
                {m.links && m.links.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 max-w-[92%]">
                    {m.links.map((link) => (
                      <Link
                        key={link.href + link.label}
                        href={link.href}
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
                      >
                        {link.label}
                        <ArrowRight className="h-3 w-3" aria-hidden />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {/* Chips rápidos */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK_TOPICS.map((topic) => (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => handleAsk(topic.prompt)}
                  className="rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition hover:border-primary/40 hover:bg-primary/5 text-left"
                >
                  {topic.label}
                </button>
              ))}
            </div>

            {submittedLeadId && waUrl && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Consulta #{submittedLeadId} enviada
                </p>
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Escribir también por WhatsApp →
                </a>
              </div>
            )}

            {/* Formulario inline de derivación real */}
            {showCaptureForm ? (
              <form
                onSubmit={handleSubmitLead}
                className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold">Enviar consulta al equipo</p>
                  <button
                    type="button"
                    onClick={() => setShowCaptureForm(false)}
                    className="text-[11px] text-[var(--muted-foreground)] hover:underline"
                  >
                    Ocultar
                  </button>
                </div>

                {/* Honeypot anti-spam */}
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.website}
                  onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                  className="hidden"
                  aria-hidden
                />

                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={form.nombre}
                    onChange={(e) => setForm((p) => ({ ...p, nombre: e.target.value }))}
                    placeholder="Tu nombre *"
                    className="h-8 text-xs bg-[var(--card)]"
                    required
                  />
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="Tu email *"
                    className="h-8 text-xs bg-[var(--card)]"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={form.telefono}
                    onChange={(e) => setForm((p) => ({ ...p, telefono: e.target.value }))}
                    placeholder="WhatsApp (ej. 341...)"
                    className="h-8 text-xs bg-[var(--card)]"
                  />
                  <Input
                    value={form.rubro}
                    onChange={(e) => setForm((p) => ({ ...p, rubro: e.target.value }))}
                    placeholder="Rubro o negocio"
                    className="h-8 text-xs bg-[var(--card)]"
                  />
                </div>

                <div className="flex gap-1.5">
                  {(["contacto", "demo", "reunion"] as const).map((tipoKey) => (
                    <button
                      key={tipoKey}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, tipo: tipoKey }))}
                      className={cn(
                        "flex-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition",
                        form.tipo === tipoKey
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]",
                      )}
                    >
                      {VENTAS_CONSULTA_TIPO_LABELS[tipoKey]}
                    </button>
                  ))}
                </div>

                <Textarea
                  value={form.mensaje}
                  onChange={(e) => setForm((p) => ({ ...p, mensaje: e.target.value }))}
                  placeholder="Contanos brevemente qué necesitás..."
                  rows={2}
                  className="text-xs bg-[var(--card)] resize-none"
                />

                {formError && <p className="text-[11px] text-destructive font-medium">{formError}</p>}

                <Button
                  type="submit"
                  size="sm"
                  disabled={submitting}
                  className="h-8 w-full bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Enviando…
                    </>
                  ) : (
                    "Enviar consulta ahora"
                  )}
                </Button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowCaptureForm(true)}
                className="w-full rounded-xl border border-dashed border-primary/40 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10 transition"
              >
                Dejar mis datos para que me contacten →
              </button>
            )}
          </div>

          {/* Input libre */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleAsk(inputText)
            }}
            className="flex items-center gap-2 border-t border-[var(--border)] bg-[var(--background)] px-3 py-2.5"
          >
            <Input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Escribí tu duda (rubro, precio, ARCA...)"
              className="h-9 flex-1 bg-[var(--card)] text-xs"
            />
            <Button
              type="submit"
              size="icon"
              className="h-9 w-9 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90"
              aria-label="Enviar mensaje"
            >
              <Send className="h-3.5 w-3.5" />
            </Button>
          </form>
        </div>
      )}
    </>
  )
}
