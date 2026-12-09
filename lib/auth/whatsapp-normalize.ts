/**
 * Normaliza números de WhatsApp argentinos al estándar internacional `+54 9 <código+número>`.
 * Devuelve `null` si el número es inválido o demasiado corto (< 10 dígitos locales).
 */
export function normalizeWhatsappAr(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Si empieza explícitamente con otro código internacional distinto a +54, conservar formato limpio
  const digits = trimmed.replace(/\D/g, "")
  if (trimmed.startsWith("+") && !digits.startsWith("54")) {
    return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null
  }

  let local = digits
  if (local.startsWith("0054")) local = local.slice(4)
  else if (local.startsWith("54")) local = local.slice(2)

  if (local.startsWith("9")) local = local.slice(1)
  if (local.startsWith("0")) local = local.slice(1)

  // Quitar prefijo histórico "15" tras el código de área cuando quedó pegado en números de 12+ dígitos
  if (local.length >= 12) {
    for (const areaLen of [2, 3, 4]) {
      if (local.slice(areaLen, areaLen + 2) === "15") {
        local = local.slice(0, areaLen) + local.slice(areaLen + 2)
        break
      }
    }
  }

  if (local.length < 10 || local.length > 11) return null
  return `+54 9 ${local}`
}

export type UtmPayload = {
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  utm_content?: string
  utm_term?: string
  fbclid?: string
  gclid?: string
}

export function sanitizeUtmPayload(raw: UtmPayload | null | undefined): UtmPayload | null {
  if (!raw) return null
  const clean: UtmPayload = {}
  const keys = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "fbclid",
    "gclid",
  ] as const

  for (const k of keys) {
    const val = typeof raw[k] === "string" ? raw[k]!.trim().slice(0, 120) : ""
    if (val) clean[k] = val
  }

  return Object.keys(clean).length > 0 ? clean : null
}

export function formatUtmNotes(utm: UtmPayload | null): string | null {
  if (!utm) return null
  const parts = Object.entries(utm).map(([k, v]) => `${k}=${v}`)
  return parts.length > 0 ? `Atribución: ${parts.join(" · ")}` : null
}
