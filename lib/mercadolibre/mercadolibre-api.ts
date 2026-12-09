import { obtenerCredencialesIntegracion, guardarCredencialesIntegracion } from "@/lib/integrations/credentials"
import { refreshMLToken } from "@/lib/integrations/oauth/mercadolibre-oauth"
import { fetchWithRetry, singleFlight } from "@/lib/integrations/http-resilience"

const API = "https://api.mercadolibre.com"

export class MercadoLibreApiError extends Error {
  constructor(message: string, public status: number) {
    super(message)
    this.name = "MercadoLibreApiError"
  }
}

/**
 * Refresca y persiste el token. Una sola corrida por empresa a la vez: el refresh_token de ML es de un solo uso,
 * si dos requests refrescan en paralelo la segunda invalida la conexión.
 */
function refreshAndStore(empresaId: number, refreshToken: string): Promise<{ token: string; sellerId: string }> {
  return singleFlight(`ml-refresh:${empresaId}`, async () => {
    const refreshed = await refreshMLToken(refreshToken)
    await guardarCredencialesIntegracion(empresaId, "mercado_libre", {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token,
      sellerId: String(refreshed.user_id),
    }, {
      tokenExpiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
    })
    return { token: refreshed.access_token, sellerId: String(refreshed.user_id) }
  })
}

/** Ante un 401: si otro request ya rotó el token usamos ese; si no, refrescamos. null = no hay cómo renovar. */
async function renewAfter401(empresaId: number, failedToken: string): Promise<string | null> {
  const { credenciales } = await obtenerCredencialesIntegracion(empresaId, "mercado_libre")
  if (credenciales.accessToken && credenciales.accessToken !== failedToken) return credenciales.accessToken
  if (!credenciales.refreshToken) return null
  return (await refreshAndStore(empresaId, credenciales.refreshToken)).token
}

async function ensureAccessToken(empresaId: number): Promise<{ token: string; sellerId: string }> {
  const { row, credenciales } = await obtenerCredencialesIntegracion(empresaId, "mercado_libre")
  const token = credenciales.accessToken
  const sellerId = credenciales.sellerId
  if (!token || !sellerId) {
    throw new MercadoLibreApiError("MERCADO_LIBRE_NO_CONFIGURADO", 401)
  }

  const expiresAt = row?.tokenExpiresAt
  const needsRefresh = expiresAt && expiresAt.getTime() < Date.now() + 60_000
  if (needsRefresh && credenciales.refreshToken) {
    return refreshAndStore(empresaId, credenciales.refreshToken)
  }

  return { token, sellerId }
}

export async function mlFetch<T>(
  empresaId: number,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const { token } = await ensureAccessToken(empresaId)
  const call = (t: string) =>
    fetchWithRetry(`${API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${t}`,
        Accept: "application/json",
        ...(init?.headers ?? {}),
      },
    })

  let res = await call(token)
  if (res.status === 401) {
    // Token vencido/revocado antes de lo que decía tokenExpiresAt: renovar y reintentar UNA vez
    const renewed = await renewAfter401(empresaId, token)
    if (renewed) res = await call(renewed)
  }

  if (!res.ok) {
    const body = await res.text()
    throw new MercadoLibreApiError(body || res.statusText, res.status)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export interface MLItemSearchResult {
  results: string[]
  paging: { total: number; offset: number; limit: number }
}

export interface MLItem {
  id: string
  title: string
  price: number
  available_quantity: number
  status: string
  permalink?: string
  seller_custom_field?: string | null
  attributes?: Array<{ id: string; value_name?: string }>
}

export interface MLOrder {
  id: number
  status: string
  total_amount: number
  buyer: { id: number; nickname?: string; first_name?: string; last_name?: string }
  order_items: Array<{
    item: { id: string; title: string; seller_custom_field?: string | null }
    quantity: number
    unit_price: number
  }>
  date_created: string
}

export interface MLOrderSearchResult {
  results: MLOrder[]
  paging: { total: number; offset: number; limit: number }
}