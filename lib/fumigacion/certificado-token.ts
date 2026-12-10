import { createHmac, timingSafeEqual } from "crypto"

/** Vigencia del QR público. No persiste en la base: va firmada en el token. */
export const CERTIFICADO_TOKEN_TTL_SEC = 365 * 24 * 60 * 60

export type CertificadoTokenPayload = {
  empresaId: number
  otId: number
  exp: number
}

export type CertificadoTokenResult =
  | { ok: true; payload: CertificadoTokenPayload }
  | { ok: false; reason: "invalido" | "vencido" }

function tokenSecret(): string {
  const dedicated = process.env.CERT_TOKEN_SECRET?.trim()
  if (dedicated) return dedicated
  const jwt = process.env.JWT_SECRET?.trim()
  if (jwt) return jwt
  throw new Error("CERT_TOKEN_SECRET o JWT_SECRET requerido para firmar el certificado")
}

function isPayload(value: unknown): value is CertificadoTokenPayload {
  if (!value || typeof value !== "object") return false
  const row = value as Record<string, unknown>
  return (
    Number.isInteger(row.empresaId) &&
    Number.isInteger(row.otId) &&
    typeof row.exp === "number" &&
    Number.isFinite(row.exp) &&
    (row.empresaId as number) > 0 &&
    (row.otId as number) > 0
  )
}

/**
 * Token `base64url(payload).base64url(hmac-sha256)`.
 * `exp` es unix seconds. Si no se pasa, vence a los 365 días.
 */
export function firmarCertificadoToken(
  input: { empresaId: number; otId: number; exp?: number },
  nowSec = Math.floor(Date.now() / 1000),
): string {
  if (!Number.isInteger(input.empresaId) || input.empresaId <= 0) {
    throw new Error("empresaId inválido")
  }
  if (!Number.isInteger(input.otId) || input.otId <= 0) {
    throw new Error("otId inválido")
  }
  const payload: CertificadoTokenPayload = {
    empresaId: input.empresaId,
    otId: input.otId,
    exp: input.exp ?? nowSec + CERTIFICADO_TOKEN_TTL_SEC,
  }
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const sig = createHmac("sha256", tokenSecret()).update(body).digest("base64url")
  return `${body}.${sig}`
}

export function verificarCertificadoToken(
  token: string,
  nowSec = Math.floor(Date.now() / 1000),
): CertificadoTokenResult {
  if (!token || typeof token !== "string") return { ok: false, reason: "invalido" }
  const parts = token.split(".")
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, reason: "invalido" }
  const [body, sig] = parts

  let expected: string
  try {
    expected = createHmac("sha256", tokenSecret()).update(body).digest("base64url")
  } catch {
    return { ok: false, reason: "invalido" }
  }

  const left = Buffer.from(sig)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { ok: false, reason: "invalido" }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"))
  } catch {
    return { ok: false, reason: "invalido" }
  }
  if (!isPayload(parsed)) return { ok: false, reason: "invalido" }
  // RFC 7519: exp es el instante en que deja de ser válido.
  if (nowSec >= parsed.exp) return { ok: false, reason: "vencido" }
  return { ok: true, payload: parsed }
}

export function urlPublicaCertificado(token: string, origin: string): string {
  const base = origin.replace(/\/$/, "")
  return `${base}/c/certificado/${token}`
}
