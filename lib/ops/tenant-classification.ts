/**
 * Clasificación pura de tenants en Claver Cloud:
 * separa clientes reales (y cuáles están pagando por Mercado Pago o manual)
 * de las cuentas/demos automáticas creadas en el sitio.
 */

export type TenantBillingCategory =
  | "pago_mp"
  | "pago_manual"
  | "mp_pendiente_o_fallido"
  | "trial_activo"
  | "sin_pago"
  | "demo_auto"

export interface TenantClassificationInput {
  nombre?: string | null
  cuit?: string | null
  email?: string | null
  usuarioEmail?: string | null
  signupOrigen?: string | null
  demoIndustryId?: string | null
  mpSubscriptionStatus?: string | null
  trialActivo?: boolean
  pagosConfirmadosCount?: number
}

export interface TenantClassificationResult {
  esDemo: boolean
  esReal: boolean
  esPagoReal: boolean
  categoria: TenantBillingCategory
  mpEstadoLabel: string
}

const DEMO_EMAIL_RE = /^(?:demo|failed-demo|qa-done)(?:-[a-z0-9-]+)?@claver\.com\.ar$/i
const GENERIC_DEMO_EMAIL_RE = /^demo@/i
const DEMO_CUIT_RE = /^(?:DEMO-(AUTO|BAR|AGENCIA|VET|TIENDA)|20-(?=.*[a-f])[0-9a-f]{8}-0)/i
const DEMO_NOMBRE_RE = /^(?:\[(?:demo|qa\s+demo)[^\]]*\]|bar demo|agencia demo|demo\s|demo\s*[—–-]|asociaci[oó]n demo)/i

function normalize(val?: string | null): string {
  return (val ?? "").trim()
}

export function isAutoDemoTenant(input: TenantClassificationInput): boolean {
  // Un tenant que pagó o autorizó Mercado Pago nunca se oculta como demo
  if (input.mpSubscriptionStatus === "authorized") return false
  if ((input.pagosConfirmadosCount ?? 0) > 0) return false

  if (input.signupOrigen === "industry_demo") return true
  if (normalize(input.demoIndustryId)) return true

  const cuit = normalize(input.cuit)
  if (cuit === "20-00000000-0" || DEMO_CUIT_RE.test(cuit)) return true

  const emails = [normalize(input.email).toLowerCase(), normalize(input.usuarioEmail).toLowerCase()].filter(Boolean)
  for (const em of emails) {
    if (em === "testing@claver.com.ar") return true
    if (DEMO_EMAIL_RE.test(em) || GENERIC_DEMO_EMAIL_RE.test(em)) return true
  }

  const nombre = normalize(input.nombre)
  if (DEMO_NOMBRE_RE.test(nombre)) return true

  return false
}

export function formatMpStatusLabel(status?: string | null): string {
  switch (status) {
    case "authorized":
      return "Pagando por Mercado Pago"
    case "pending":
      return "MP pendiente de cobro"
    case "paused":
      return "MP pausado"
    case "cancelled":
      return "MP cancelado"
    default:
      return status ? `MP: ${status}` : "Sin suscripción MP"
  }
}

export function classifyTenantBilling(input: TenantClassificationInput): TenantClassificationResult {
  const mpStatus = input.mpSubscriptionStatus ?? null
  const pagosCount = input.pagosConfirmadosCount ?? 0

  if (mpStatus === "authorized") {
    return {
      esDemo: false,
      esReal: true,
      esPagoReal: true,
      categoria: "pago_mp",
      mpEstadoLabel: "Pagando por Mercado Pago",
    }
  }

  if (isAutoDemoTenant(input)) {
    return {
      esDemo: true,
      esReal: false,
      esPagoReal: false,
      categoria: "demo_auto",
      mpEstadoLabel: "Demo automática",
    }
  }

  if (pagosCount > 0) {
    return {
      esDemo: false,
      esReal: true,
      esPagoReal: true,
      categoria: "pago_manual",
      mpEstadoLabel: "Pago registrado",
    }
  }

  if (mpStatus === "pending" || mpStatus === "paused" || mpStatus === "cancelled") {
    return {
      esDemo: false,
      esReal: true,
      esPagoReal: false,
      categoria: "mp_pendiente_o_fallido",
      mpEstadoLabel: formatMpStatusLabel(mpStatus),
    }
  }

  if (input.trialActivo) {
    return {
      esDemo: false,
      esReal: true,
      esPagoReal: false,
      categoria: "trial_activo",
      mpEstadoLabel: "En trial (sin MP)",
    }
  }

  return {
    esDemo: false,
    esReal: true,
    esPagoReal: false,
    categoria: "sin_pago",
    mpEstadoLabel: "Sin suscripción MP",
  }
}

const CATEGORY_ORDER: Record<TenantBillingCategory, number> = {
  pago_mp: 0,
  pago_manual: 1,
  mp_pendiente_o_fallido: 2,
  trial_activo: 3,
  sin_pago: 4,
  demo_auto: 5,
}

export function sortBillingCategoryOrder(cat: TenantBillingCategory): number {
  return CATEGORY_ORDER[cat] ?? 9
}
