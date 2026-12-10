import { createHash } from "node:crypto"
import { afterEach, describe, expect, it } from "vitest"
import {
  bunnyEmbedUrl,
  detectarProveedor,
  parseVideoRef,
  planDirectUpload,
  signBunnyEmbed,
} from "@/lib/academy/video-provider"

const ENV_KEYS = [
  "BUNNY_STREAM_API_KEY",
  "BUNNY_STREAM_LIBRARY_ID",
  "BUNNY_STREAM_TOKEN_KEY",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_STREAM_TOKEN",
] as const

const YT = "M7lc1UVf-VE"

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key]
})

describe("parseVideoRef costo cero", () => {
  it("normaliza YouTube watch, youtu.be, live y embed", () => {
    const urls = [
      `https://www.youtube.com/watch?v=${YT}&t=12s`,
      `https://youtu.be/${YT}`,
      `https://www.youtube.com/live/${YT}`,
      `https://www.youtube.com/embed/${YT}`,
      YT,
    ]
    for (const url of urls) {
      const parsed = parseVideoRef("youtube", url)
      expect(parsed.ok).toBe(true)
      if (!parsed.ok) continue
      expect(parsed.videoRef).toBe(YT)
      expect(parsed.embedUrl).toBe(`https://www.youtube-nocookie.com/embed/${YT}?rel=0&modestbranding=1`)
      expect(parsed.modo).toBe("costo-cero")
      expect(parsed.joinUrl).toBeNull()
    }
  })

  it("normaliza Vimeo y Loom", () => {
    const vimeo = parseVideoRef("vimeo", "https://vimeo.com/123456789")
    expect(vimeo.ok && vimeo.embedUrl).toBe("https://player.vimeo.com/video/123456789")
    const loom = parseVideoRef("loom", "https://www.loom.com/share/abcdef1234567890abcd")
    expect(loom.ok && loom.embedUrl).toBe("https://www.loom.com/embed/abcdef1234567890abcd")
    expect(loom.ok && loom.modo).toBe("costo-cero")
  })

  it("acepta un vivo de Meet, Zoom o Daily como join URL https", () => {
    const meet = parseVideoRef("external_live", "https://meet.google.com/abc-defg-hij")
    expect(meet.ok && meet.joinUrl).toBe("https://meet.google.com/abc-defg-hij")
    expect(meet.ok && meet.embedUrl).toBeNull()
    expect(detectarProveedor("https://us02web.zoom.us/j/123")).toBe("external_live")
    expect(detectarProveedor("https://claver.daily.co/aula")).toBe("external_live")
    expect(parseVideoRef("external_live", "http://meet.google.com/abc").ok).toBe(false)
  })
})

describe("Bunny y Cloudflare", () => {
  it("firma el embed de Bunny con SHA-256 y expiración de 2 horas", () => {
    process.env.BUNNY_STREAM_API_KEY = "api-key-secreta"
    process.env.BUNNY_STREAM_LIBRARY_ID = "42"
    process.env.BUNNY_STREAM_TOKEN_KEY = "tok"
    const now = 1_700_000_000_000
    const expires = Math.floor(now / 1000) + 2 * 60 * 60
    const token = signBunnyEmbed("vid-1", expires, "tok")
    expect(token).toBe(createHash("sha256").update(`tokvid-1${expires}`, "utf8").digest("hex"))
    const parsed = parseVideoRef("bunny", "vid-1", now)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.modo).toBe("firmado")
    expect(parsed.embedUrl).toBe(bunnyEmbedUrl("42", "vid-1", token, expires))
    expect(parsed.embedUrl).not.toContain("api-key-secreta")
  })

  it("responde 503 si faltan las env de Bunny o Cloudflare", () => {
    const bunny = parseVideoRef("bunny", "vid-1")
    expect(bunny.ok).toBe(false)
    if (!bunny.ok) {
      expect(bunny.status).toBe(503)
      expect(bunny.error).toContain("BUNNY_STREAM_API_KEY")
      expect(bunny.error).toContain("BUNNY_STREAM_LIBRARY_ID")
      expect(bunny.error).toContain("BUNNY_STREAM_TOKEN_KEY")
    }
    const upload = planDirectUpload("bunny")
    expect(upload.ok).toBe(false)
    if (!upload.ok) expect(upload.status).toBe(503)

    const cf = parseVideoRef("cloudflare", "cf-uid")
    expect(cf.ok).toBe(false)
    if (!cf.ok) {
      expect(cf.status).toBe(503)
      expect(cf.error).toContain("CLOUDFLARE_ACCOUNT_ID")
      expect(cf.error).toContain("CLOUDFLARE_STREAM_TOKEN")
    }
    const uploadCf = planDirectUpload("cloudflare")
    expect(uploadCf.ok).toBe(false)
  })

  it("YouTube en el alta directa queda en modo costo cero, sin URL inventada", () => {
    const plan = planDirectUpload("youtube")
    expect(plan.ok && plan.mode).toBe("costo-cero")
    if (plan.ok && plan.mode === "costo-cero") {
      expect(plan.mensaje.toLowerCase()).toContain("costo usd 0")
      expect("uploadUrl" in plan).toBe(false)
    }
  })
})
