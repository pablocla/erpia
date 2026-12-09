/**
 * Resiliencia HTTP para integraciones (Mercado Libre, Tienda Nube).
 * - Timeout por request (AbortSignal.timeout) para que un socket colgado no bloquee el sync/webhook.
 * - Reintentos acotados con backoff solo cuando es seguro: errores de red/timeout y 429/502/503/504
 *   en métodos idempotentes (GET/HEAD/PUT/PATCH/DELETE); en POST solo 429 (el server no procesó nada).
 * - singleFlight: colapsa ejecuciones concurrentes con la misma clave (refresh de token, webhooks duplicados).
 */

export interface FetchRetryOptions {
  timeoutMs?: number
  retries?: number
  baseDelayMs?: number
  maxDelayMs?: number
}

const IDEMPOTENT = new Set(["GET", "HEAD", "PUT", "PATCH", "DELETE"])

export const DEFAULT_TIMEOUT_MS = 15_000
export const DEFAULT_RETRIES = 2

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

function retryAfterMs(res: Response, fallback: number, max: number): number {
  const raw = res.headers?.get?.("retry-after")
  const secs = raw ? Number(raw) : NaN
  if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, max)
  return fallback
}

function statusRetryable(status: number, method: string): boolean {
  if (status === 429) return true
  if (!IDEMPOTENT.has(method)) return false
  return status === 502 || status === 503 || status === 504
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit | undefined,
  opts: FetchRetryOptions = {},
): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase()
  const retries = opts.retries ?? DEFAULT_RETRIES
  const base = opts.baseDelayMs ?? 400
  const max = opts.maxDelayMs ?? 5_000
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS

  let attempt = 0
  for (;;) {
    const delay = Math.min(base * 2 ** attempt, max)
    try {
      const res = await fetch(url, {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(timeoutMs),
      })
      if (!res.ok && attempt < retries && statusRetryable(res.status, method)) {
        await sleep(retryAfterMs(res, delay, max))
        attempt++
        continue
      }
      return res
    } catch (err) {
      // Red/timeout: en POST puede haber sido procesado → no reintentar a ciegas
      if (attempt < retries && IDEMPOTENT.has(method)) {
        await sleep(delay)
        attempt++
        continue
      }
      throw err
    }
  }
}

/** 4xx (salvo 408/429) = permanente; todo lo demás (5xx, red, timeout, DB) = transitorio. */
export function isTransientIntegrationError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status
  if (typeof status === "number") {
    if (status === 408 || status === 429) return true
    return status >= 500
  }
  return true
}

const inflight = new Map<string, Promise<unknown>>()

export function singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key)
  if (existing) return existing as Promise<T>
  const p = fn().finally(() => {
    if (inflight.get(key) === p) inflight.delete(key)
  })
  inflight.set(key, p)
  return p
}
