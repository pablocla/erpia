import { getStripeRuntimeConfig } from "@/lib/stripe/stripe-config"

/**
 * Customer Portal de la suscripción Claver.
 * No usa el mock de `createStripeCheckoutSession`: sin STRIPE_SECRET_KEY el route responde 503.
 * No hay `stripeCustomerId` en Empresa: se busca por metadata y, si no existe, se crea.
 * El id queda solo en Stripe hasta aplicar prisma/proposals/gb05-empresa-stripe-customer.sql.
 */
export async function abrirPortalFacturacionEmpresa(input: {
  empresaId: number
  email: string | null
  nombre: string | null
  returnUrl: string
}): Promise<{ url: string }> {
  const empresaId = String(input.empresaId)
  const customerId = await findOrCreateCustomer(empresaId, input.email, input.nombre)
  const session = await stripeRequest("POST", "/billing_portal/sessions", {
    customer: customerId,
    return_url: input.returnUrl,
  })
  if (typeof session.url !== "string" || !session.url.startsWith("https://")) {
    throw new Error("Stripe no devolvió la URL del portal")
  }
  return { url: session.url }
}

async function findOrCreateCustomer(
  empresaId: string,
  email: string | null,
  nombre: string | null,
): Promise<string> {
  try {
    const search = await stripeRequest("GET", "/customers/search", {
      query: `metadata['empresaId']:'${empresaId}'`,
      limit: "1",
    })
    const found = customerIdForEmpresa(search, empresaId)
    if (found) return found
  } catch (err) {
    console.error("[stripe] customers.search", err instanceof Error ? err.message : "error")
  }

  try {
    const list = await stripeRequest("GET", "/customers", { limit: "100" })
    const found = customerIdForEmpresa(list, empresaId)
    if (found) return found
  } catch (err) {
    console.error("[stripe] customers.list", err instanceof Error ? err.message : "error")
  }

  const params: Record<string, string> = { "metadata[empresaId]": empresaId }
  if (email?.trim()) params.email = email.trim()
  if (nombre?.trim()) params.name = nombre.trim().slice(0, 256)
  const created = await stripeRequest("POST", "/customers", params)
  if (typeof created.id !== "string" || !created.id) {
    throw new Error("Stripe no devolvió el customer")
  }
  return created.id
}

function customerIdForEmpresa(payload: Record<string, unknown>, empresaId: string): string | null {
  const data = payload.data
  if (!Array.isArray(data)) return null
  for (const item of data) {
    if (!item || typeof item !== "object") continue
    const row = item as { id?: unknown; metadata?: unknown }
    if (typeof row.id !== "string") continue
    if (!row.metadata || typeof row.metadata !== "object") continue
    if ((row.metadata as Record<string, unknown>).empresaId === empresaId) return row.id
  }
  return null
}

async function stripeRequest(
  method: "GET" | "POST",
  path: string,
  params?: Record<string, string>,
): Promise<Record<string, unknown>> {
  const key = process.env.STRIPE_SECRET_KEY?.trim()
  if (!key) throw new Error("Stripe no configurado")

  const headers: Record<string, string> = { Authorization: `Bearer ${key}` }
  let url = `${getStripeRuntimeConfig().apiBase}${path}`
  let body: string | undefined
  if (params && Object.keys(params).length > 0) {
    const form = new URLSearchParams()
    for (const [name, value] of Object.entries(params)) form.append(name, value)
    if (method === "GET") url = `${url}?${form.toString()}`
    else {
      body = form.toString()
      headers["Content-Type"] = "application/x-www-form-urlencoded"
    }
  }

  const res = await fetch(url, { method, headers, body })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    const err = data.error as { message?: string } | undefined
    throw new Error(err?.message ?? `Stripe error ${res.status}`)
  }
  return data
}
