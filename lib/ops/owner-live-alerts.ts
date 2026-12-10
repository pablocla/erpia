import { CLAVER_OWNER_EMAIL } from "@/lib/brand"
import { emailService } from "@/lib/email/email-service"

export type OwnerAlertKind = "new_visit" | "new_signup" | "mp_checkout" | "test"

export type OwnerAlertEvent =
  | {
      kind: "new_visit"
      sessionId: string
      path: string
      source?: string | null
      referrer?: string | null
    }
  | {
      kind: "new_signup"
      empresaId: number
      negocio: string
      nombre: string
      email: string
      telefono?: string | null
      rubro?: string | null
    }
  | {
      kind: "mp_checkout"
      empresaId: number
      payerEmail: string
      planName: string
      amountConIvaArs: number
      mpSubscriptionId: string
    }
  | {
      kind: "test"
      actor?: string | null
    }

export interface OwnerAlertChannelsStatus {
  telegramConfigured: boolean
  emailConfigured: boolean
  targetEmail: string
  visitAlertsEnabled: boolean
  anyConfigured: boolean
}

const BOT_UA_RE =
  /bot|crawl|spider|slurp|headless|lighthouse|vercel|curl|wget|python|postman|insomnia|facebookexternalhit|whatsapp|pingdom|uptimerobot|bingpreview|google-inspectiontool|ahrefs|semrush/i

const ADMIN_OR_INTERNAL_PREFIXES = ["/claver-cloud", "/dashboard", "/api", "/_next"]

/** In-memory deduplication for serverless warm containers (backed by DB count check on pageview). */
const alertedVisitSessions = new Set<string>()
const MAX_ALERTED_CACHE = 500

export function isBotUserAgent(ua?: string | null): boolean {
  if (!ua) return false
  return BOT_UA_RE.test(ua)
}

export function isPublicMarketingPath(path?: string | null): boolean {
  if (!path) return false
  return !ADMIN_OR_INTERNAL_PREFIXES.some((p) => path.startsWith(p))
}

export function rememberAlertedSession(sessionId: string): boolean {
  if (alertedVisitSessions.has(sessionId)) return false
  if (alertedVisitSessions.size >= MAX_ALERTED_CACHE) {
    const first = alertedVisitSessions.values().next().value
    if (first) alertedVisitSessions.delete(first)
  }
  alertedVisitSessions.add(sessionId)
  return true
}

function getTelegramConfig(): { token: string; chatId: string } | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  const chatId =
    process.env.TELEGRAM_OWNER_CHAT_ID?.trim() ||
    process.env.TELEGRAM_CHAT_ID?.trim() ||
    process.env.TELEGRAM_ADMIN_CHAT_ID?.trim()
  if (!token || !chatId) return null
  return { token, chatId }
}

function isEmailConfigured(): boolean {
  if (process.env.RESEND_API_KEY?.trim()) return true
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  )
}

export function getOwnerAlertChannelsStatus(): OwnerAlertChannelsStatus {
  const telegramConfigured = Boolean(getTelegramConfig())
  const emailConfigured = isEmailConfigured()
  const targetEmail = (process.env.CLAVER_ALERT_EMAIL?.trim() || CLAVER_OWNER_EMAIL).toLowerCase()
  const visitAlertsEnabled = process.env.CLAVER_ALERT_ON_VISIT !== "0"
  return {
    telegramConfigured,
    emailConfigured,
    targetEmail,
    visitAlertsEnabled,
    anyConfigured: telegramConfigured || emailConfigured,
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function formatMessage(event: OwnerAlertEvent): {
  subject: string
  telegramText: string
  html: string
} {
  const horaAr = new Date().toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })

  if (event.kind === "new_visit") {
    const src = event.source?.trim() || "Directo"
    const refLine = event.referrer ? `Referrer: ${event.referrer}` : null
    const subject = `Nueva visita en Claver: ${event.path}`
    const lines = [
      `👀 Nueva visita en Claver`,
      `• Página: ${event.path}`,
      `• Origen: ${src}`,
      refLine ? `• ${refLine}` : null,
      `• Hora AR: ${horaAr}`,
      `Ver recorrido: https://claver.com.ar/claver-cloud`,
    ].filter(Boolean) as string[]
    const html = `<h3>Nueva visita en Claver</h3><ul><li><b>Página:</b> ${escapeHtml(event.path)}</li><li><b>Origen:</b> ${escapeHtml(src)}</li>${refLine ? `<li><b>Referrer:</b> ${escapeHtml(event.referrer!)}</li>` : ""}<li><b>Hora AR:</b> ${escapeHtml(horaAr)}</li></ul><p><a href="https://claver.com.ar/claver-cloud">Abrir Claver Cloud</a></p>`
    return { subject, telegramText: lines.join("\n"), html }
  }

  if (event.kind === "new_signup") {
    const subject = `Nuevo registro real en Claver: ${event.negocio}`
    const lines = [
      `🚀 Nuevo registro en Claver (#${event.empresaId})`,
      `• Negocio: ${event.negocio}`,
      `• Contacto: ${event.nombre} (${event.email})`,
      event.telefono ? `• Tel/WA: ${event.telefono}` : null,
      event.rubro ? `• Rubro: ${event.rubro}` : null,
      `• Hora AR: ${horaAr}`,
      `Ver: https://claver.com.ar/claver-cloud/registros`,
    ].filter(Boolean) as string[]
    const html = `<h3>Nuevo registro real en Claver</h3><ul><li><b>Empresa:</b> #${event.empresaId} ${escapeHtml(event.negocio)}</li><li><b>Usuario:</b> ${escapeHtml(event.nombre)} (${escapeHtml(event.email)})</li>${event.telefono ? `<li><b>Teléfono:</b> ${escapeHtml(event.telefono)}</li>` : ""}${event.rubro ? `<li><b>Rubro:</b> ${escapeHtml(event.rubro)}</li>` : ""}</ul><p><a href="https://claver.com.ar/claver-cloud/registros">Ver en Claver Cloud</a></p>`
    return { subject, telegramText: lines.join("\n"), html }
  }

  if (event.kind === "mp_checkout") {
    const montoFmt = new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 0,
    }).format(event.amountConIvaArs)
    const subject = `Checkout Mercado Pago iniciado: ${montoFmt}`
    const lines = [
      `💳 Alguien inició pago en Mercado Pago`,
      `• Empresa: #${event.empresaId}`,
      `• Plan: ${event.planName} (${montoFmt} IVA incl.)`,
      `• Email pagador: ${event.payerEmail}`,
      `• MP Sub: ${event.mpSubscriptionId}`,
      `Ver: https://claver.com.ar/claver-cloud/billing`,
    ]
    const html = `<h3>Alguien inició checkout en Mercado Pago</h3><ul><li><b>Empresa:</b> #${event.empresaId}</li><li><b>Plan:</b> ${escapeHtml(event.planName)} (${escapeHtml(montoFmt)})</li><li><b>Email:</b> ${escapeHtml(event.payerEmail)}</li><li><b>Preapproval:</b> ${escapeHtml(event.mpSubscriptionId)}</li></ul><p><a href="https://claver.com.ar/claver-cloud/billing">Ver Billing en Claver Cloud</a></p>`
    return { subject, telegramText: lines.join("\n"), html }
  }

  const subject = "Prueba de alertas Claver Cloud OK"
  const actor = event.actor?.trim() || CLAVER_OWNER_EMAIL
  const lines = [
    `✅ Alerta de prueba Claver Cloud funcionando`,
    `• Disparada por: ${actor}`,
    `• Hora AR: ${horaAr}`,
    `Cuando entre gente a claver.com.ar te aviso acá.`,
  ]
  const html = `<p>Alerta de prueba de <b>Claver Cloud</b> disparada por ${escapeHtml(actor)} a las ${escapeHtml(horaAr)}.</p>`
  return { subject, telegramText: lines.join("\n"), html }
}

async function sendTelegram(text: string): Promise<boolean> {
  const tg = getTelegramConfig()
  if (!tg) return false
  try {
    const res = await fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: tg.chatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(4500),
    })
    return res.ok
  } catch {
    return false
  }
}

async function sendOwnerEmail(subject: string, html: string, text: string, to: string): Promise<boolean> {
  if (!isEmailConfigured()) return false
  try {
    const res = await emailService.enviar({ to, subject, html, text })
    return Boolean(res.ok)
  } catch {
    return false
  }
}

export async function notifyOwnerEvent(
  event: OwnerAlertEvent,
): Promise<{ sent: boolean; telegram: boolean; email: boolean }> {
  const status = getOwnerAlertChannelsStatus()
  if (!status.anyConfigured) {
    return { sent: false, telegram: false, email: false }
  }

  const { subject, telegramText, html } = formatMessage(event)
  const [telegram, email] = await Promise.all([
    sendTelegram(telegramText),
    sendOwnerEmail(subject, html, telegramText, status.targetEmail),
  ])

  return { sent: telegram || email, telegram, email }
}
