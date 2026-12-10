/**
 * URL pública canónica de la app (webhooks MP, back_urls, links).
 * Preferir NEXT_PUBLIC_BASE_URL; fallback APP_URL / VERCEL_URL.
 */
export function getPublicAppUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.VERCEL_URL?.trim() ||
    ""

  if (!raw) return "http://localhost:3000"
  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw.replace(/\/$/, "")
  }
  return `https://${raw.replace(/\/$/, "")}`
}

/**
 * Origen para links que salen del request (QR del certificado, return del portal).
 * Solo `NEXT_PUBLIC_APP_URL`. Si falta o es inválida, el origin del request.
 * No usa el fallback localhost de getPublicAppUrl.
 */
export function resolveAppOrigin(requestOrigin: string): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (!raw) return requestOrigin.replace(/\/$/, "")
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    return new URL(withProto).origin
  } catch {
    return requestOrigin.replace(/\/$/, "")
  }
}
