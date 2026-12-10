import { createHash } from "node:crypto"

export const VIDEO_PROVIDERS = [
  "youtube",
  "vimeo",
  "loom",
  "mp4",
  "bunny",
  "cloudflare",
  "external_live",
] as const

export type VideoProvider = (typeof VIDEO_PROVIDERS)[number]

export type PlaybackOk = {
  ok: true
  provider: VideoProvider
  videoRef: string
  embedUrl: string | null
  joinUrl: string | null
  modo: "costo-cero" | "firmado"
}

export type ProviderError = {
  ok: false
  status: 400 | 503
  error: string
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/

export function bunnyConfig():
  | { apiKey: string; libraryId: string; tokenKey: string }
  | null {
  const apiKey = process.env.BUNNY_STREAM_API_KEY?.trim()
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim()
  const tokenKey = process.env.BUNNY_STREAM_TOKEN_KEY?.trim()
  if (!apiKey || !libraryId || !tokenKey) return null
  return { apiKey, libraryId, tokenKey }
}

export function cloudflareConfig(): { accountId: string; token: string } | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim()
  const token = process.env.CLOUDFLARE_STREAM_TOKEN?.trim()
  if (!accountId || !token) return null
  return { accountId, token }
}

/** SHA-256 hex de `tokenKey + videoId + expires` (embed token de Bunny Stream, 2 h). */
export function signBunnyEmbed(videoId: string, expiresUnix: number, tokenKey: string): string {
  return createHash("sha256").update(`${tokenKey}${videoId}${expiresUnix}`, "utf8").digest("hex")
}

export function bunnyEmbedUrl(libraryId: string, videoId: string, token: string, expiresUnix: number): string {
  const url = new URL(`https://iframe.mediadelivery.net/embed/${libraryId}/${videoId}`)
  url.searchParams.set("token", token)
  url.searchParams.set("expires", String(expiresUnix))
  return url.toString()
}

function youtubeIdFrom(input: string): string | null {
  const raw = input.trim()
  if (YOUTUBE_ID.test(raw)) return raw
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^www\./, "")
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? ""
    return YOUTUBE_ID.test(id) ? id : null
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    const watch = url.searchParams.get("v")
    if (watch && YOUTUBE_ID.test(watch)) return watch
    const parts = url.pathname.split("/").filter(Boolean)
    const marker = parts[0]
    if ((marker === "live" || marker === "embed" || marker === "shorts") && parts[1] && YOUTUBE_ID.test(parts[1])) {
      return parts[1]
    }
  }
  return null
}

function vimeoIdFrom(input: string): string | null {
  const raw = input.trim()
  if (/^\d{6,12}$/.test(raw)) return raw
  try {
    const url = new URL(raw)
    const host = url.hostname.replace(/^www\./, "")
    if (host !== "vimeo.com" && host !== "player.vimeo.com") return null
    const parts = url.pathname.split("/").filter(Boolean)
    const id = parts[0] === "video" ? parts[1] : parts[parts.length - 1]
    return id && /^\d{6,12}$/.test(id) ? id : null
  } catch {
    return null
  }
}

function loomIdFrom(input: string): string | null {
  const raw = input.trim()
  if (/^[a-f0-9]{20,40}$/i.test(raw)) return raw
  try {
    const url = new URL(raw)
    const host = url.hostname.replace(/^www\./, "")
    if (host !== "loom.com") return null
    const parts = url.pathname.split("/").filter(Boolean)
    const id = parts[0] === "share" || parts[0] === "embed" ? parts[1] : parts[0]
    return id && /^[a-zA-Z0-9]{8,}$/.test(id) ? id : null
  } catch {
    return null
  }
}

function httpsUrl(input: string): string | null {
  try {
    const url = new URL(input.trim())
    if (url.protocol !== "https:") return null
    return url.toString()
  } catch {
    return null
  }
}

export function parseVideoRef(
  provider: VideoProvider,
  videoRef: string,
  nowMs = Date.now(),
): PlaybackOk | ProviderError {
  const ref = videoRef.trim()
  if (!ref) return { ok: false, status: 400, error: "Falta el video" }

  if (provider === "youtube") {
    const id = youtubeIdFrom(ref)
    if (!id) return { ok: false, status: 400, error: "Link de YouTube inválido" }
    const embed = new URL(`https://www.youtube-nocookie.com/embed/${id}`)
    embed.searchParams.set("rel", "0")
    embed.searchParams.set("modestbranding", "1")
    return { ok: true, provider, videoRef: id, embedUrl: embed.toString(), joinUrl: null, modo: "costo-cero" }
  }

  if (provider === "vimeo") {
    const id = vimeoIdFrom(ref)
    if (!id) return { ok: false, status: 400, error: "Link de Vimeo inválido" }
    return {
      ok: true,
      provider,
      videoRef: id,
      embedUrl: `https://player.vimeo.com/video/${id}`,
      joinUrl: null,
      modo: "costo-cero",
    }
  }

  if (provider === "loom") {
    const id = loomIdFrom(ref)
    if (!id) return { ok: false, status: 400, error: "Link de Loom inválido" }
    return {
      ok: true,
      provider,
      videoRef: id,
      embedUrl: `https://www.loom.com/embed/${id}`,
      joinUrl: null,
      modo: "costo-cero",
    }
  }

  if (provider === "mp4") {
    const url = httpsUrl(ref)
    if (!url) return { ok: false, status: 400, error: "El MP4 tiene que ser una URL https" }
    return { ok: true, provider, videoRef: url, embedUrl: url, joinUrl: null, modo: "costo-cero" }
  }

  if (provider === "external_live") {
    const url = httpsUrl(ref)
    if (!url) return { ok: false, status: 400, error: "El vivo tiene que ser una URL https (Meet, Zoom o Daily)" }
    return { ok: true, provider, videoRef: url, embedUrl: null, joinUrl: url, modo: "costo-cero" }
  }

  if (provider === "bunny") {
    const cfg = bunnyConfig()
    if (!cfg) {
      return {
        ok: false,
        status: 503,
        error: "Bunny Stream no está configurado. Definí BUNNY_STREAM_API_KEY, BUNNY_STREAM_LIBRARY_ID y BUNNY_STREAM_TOKEN_KEY.",
      }
    }
    const videoId = ref
    const expiresUnix = Math.floor(nowMs / 1000) + 2 * 60 * 60
    const token = signBunnyEmbed(videoId, expiresUnix, cfg.tokenKey)
    return {
      ok: true,
      provider,
      videoRef: videoId,
      embedUrl: bunnyEmbedUrl(cfg.libraryId, videoId, token, expiresUnix),
      joinUrl: null,
      modo: "firmado",
    }
  }

  const cf = cloudflareConfig()
  if (!cf) {
    return {
      ok: false,
      status: 503,
      error: "Cloudflare Stream no está configurado. Definí CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_STREAM_TOKEN.",
    }
  }
  const expiresUnix = Math.floor(nowMs / 1000) + 2 * 60 * 60
  const token = createHash("sha256").update(`${cf.token}${ref}${expiresUnix}`, "utf8").digest("hex")
  const embed = new URL(`https://iframe.cloudflarestream.com/${encodeURIComponent(ref)}`)
  embed.searchParams.set("token", token)
  embed.searchParams.set("expires", String(expiresUnix))
  return { ok: true, provider: "cloudflare", videoRef: ref, embedUrl: embed.toString(), joinUrl: null, modo: "firmado" }
}

export type UploadPlan =
  | {
      ok: true
      mode: "costo-cero"
      provider: "youtube" | "vimeo" | "loom" | "mp4" | "external_live"
      mensaje: string
    }
  | {
      ok: true
      mode: "direct"
      provider: "bunny" | "cloudflare"
      uploadUrl: string
      headers: Record<string, string>
    }
  | ProviderError

/** No llama a la red. 503 si Bunny o Cloudflare no tienen env. Nunca inventa una URL. */
export function planDirectUpload(provider: string): UploadPlan {
  if (provider === "youtube" || provider === "vimeo" || provider === "loom" || provider === "mp4" || provider === "external_live") {
    return {
      ok: true,
      mode: "costo-cero",
      provider,
      mensaje: "Costo USD 0. Pegá el link unlisted, el vivo o el MP4. No hace falta cuenta paga de video.",
    }
  }
  if (provider === "bunny") {
    const cfg = bunnyConfig()
    if (!cfg) {
      return {
        ok: false,
        status: 503,
        error: "Bunny Stream no está configurado. Definí BUNNY_STREAM_API_KEY, BUNNY_STREAM_LIBRARY_ID y BUNNY_STREAM_TOKEN_KEY.",
      }
    }
    return {
      ok: true,
      mode: "direct",
      provider: "bunny",
      uploadUrl: `https://video.bunnycdn.com/library/${cfg.libraryId}/videos`,
      headers: { AccessKey: cfg.apiKey, "Content-Type": "application/json" },
    }
  }
  if (provider === "cloudflare") {
    const cfg = cloudflareConfig()
    if (!cfg) {
      return {
        ok: false,
        status: 503,
        error: "Cloudflare Stream no está configurado. Definí CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_STREAM_TOKEN.",
      }
    }
    return {
      ok: true,
      mode: "direct",
      provider: "cloudflare",
      uploadUrl: `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/stream/direct_upload`,
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    }
  }
  return { ok: false, status: 400, error: "Proveedor de video desconocido" }
}

/** Detecta el proveedor si el creador pega un link. */
export function detectarProveedor(input: string): VideoProvider | null {
  const value = input.trim()
  if (youtubeIdFrom(value)) return "youtube"
  if (vimeoIdFrom(value)) return "vimeo"
  if (loomIdFrom(value)) return "loom"
  try {
    const url = new URL(value)
    const host = url.hostname.replace(/^www\./, "")
    if (host === "meet.google.com" || host.endsWith("zoom.us") || host === "daily.co" || host.endsWith(".daily.co")) {
      return "external_live"
    }
    if (url.protocol === "https:" && url.pathname.toLowerCase().endsWith(".mp4")) return "mp4"
  } catch {
    return null
  }
  return null
}
