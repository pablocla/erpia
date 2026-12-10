import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

/**
 * Cupo en memoria: 30 requests / 60 s por código de dispositivo.
 * En serverless cada instancia tiene su propio mapa: el límite NO es global.
 */
const DEVICE_INGEST_LIMIT = 30
const DEVICE_INGEST_WINDOW_MS = 60_000

type Bucket = { count: number; resetAt: number }

const ingestBuckets = new Map<string, Bucket>()

export type DeviceAuthState = {
  deviceKeyHash: string | null
  salaId: number | null
  raw: Record<string, unknown>
}

export function hashDeviceKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex")
}

/** 32 bytes aleatorios, base64url. Se muestra una sola vez al rotar. */
export function generateDeviceKey(): string {
  return randomBytes(32).toString("base64url")
}

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function readSalaId(raw: Record<string, unknown>): number | null {
  const salaId = raw.salaId
  return typeof salaId === "number" && Number.isInteger(salaId) ? salaId : null
}

/**
 * Lee el hash y la sala opcional desde endpointConfig (string, no Json).
 * Texto plano se conserva como `{ endpoint }` para no pisarlo al rotar la key.
 */
export function readDeviceAuth(endpointConfig: string | null): DeviceAuthState {
  if (endpointConfig == null || endpointConfig.trim() === "") {
    return { deviceKeyHash: null, salaId: null, raw: {} }
  }

  try {
    const parsed = asObject(JSON.parse(endpointConfig))
    if (parsed) {
      const hash = parsed.deviceKeyHash
      return {
        deviceKeyHash: typeof hash === "string" && hash.length > 0 ? hash : null,
        salaId: readSalaId(parsed),
        raw: { ...parsed },
      }
    }
  } catch {
    // texto plano (topic MQTT, URL, etc.)
  }

  return {
    deviceKeyHash: null,
    salaId: null,
    raw: { endpoint: endpointConfig },
  }
}

/**
 * Devuelve el JSON string nuevo. `salaId` undefined no pisa el valor anterior;
 * `null` lo borra. El resto de las keys se mantienen.
 */
export function withDeviceKey(
  endpointConfig: string | null,
  hash: string,
  salaId?: number | null,
): string {
  const { raw } = readDeviceAuth(endpointConfig)
  const next: Record<string, unknown> = { ...raw }
  next.deviceKeyHash = hash
  next.deviceKeyRotatedAt = new Date().toISOString()
  if (salaId !== undefined) next.salaId = salaId
  return JSON.stringify(next)
}

/** Compara SHA-256(header) con el hash guardado. No lanza si los largos difieren. */
export function verifyDeviceKey(
  headerKey: string | null | undefined,
  storedHash: string | null | undefined,
): boolean {
  if (!headerKey || !storedHash) return false
  const computed = hashDeviceKey(headerKey)
  const stored = storedHash.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(stored)) return false
  const left = Buffer.from(computed, "utf8")
  const right = Buffer.from(stored, "utf8")
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export function consumeDeviceIngestSlot(
  codigo: string,
  now = Date.now(),
): { ok: true } | { ok: false; retryAfterSec: number } {
  const key = codigo.trim()
  if (ingestBuckets.size > 5000) {
    for (const [id, bucket] of ingestBuckets) {
      if (now >= bucket.resetAt) ingestBuckets.delete(id)
    }
  }

  const current = ingestBuckets.get(key)
  if (!current || now >= current.resetAt) {
    ingestBuckets.set(key, { count: 1, resetAt: now + DEVICE_INGEST_WINDOW_MS })
    return { ok: true }
  }
  if (current.count >= DEVICE_INGEST_LIMIT) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    }
  }
  current.count += 1
  return { ok: true }
}

export function resetDeviceIngestRateLimit(): void {
  ingestBuckets.clear()
}
