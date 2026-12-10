/**
 * G-03 — Auditoría por HANDLER de rutas bajo app/api/pos y app/api/caja.
 * Regla: cada handler HTTP (GET/POST/PUT/PATCH/DELETE…) debe autenticar con getAuthContext o withAuthAndTenant.
 * Además, los handlers sensibles de CLV-06 deben exigir requirePermiso.
 * Lo usan scripts/audit-api-guards.mjs (CI) y __tests__/auth/api-guards-pos-caja.test.ts (npm test).
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, relative } from "node:path"

export const AUTH_GUARDS = ["getAuthContext", "withAuthAndTenant"]
export const PERMISO_GUARD = "requirePermiso"
export const GUARDED_PREFIXES = ["pos", "caja"]

/** `ruta relativa a app/api` + método → requiere además requirePermiso (CLV-06 + G-03). */
export const SENSITIVE_HANDLERS = [
  "pos/anular-venta:POST",
  "pos/devolucion:POST",
  "pos/cierre-z:POST",
  "caja/movimientos:POST",
  "pos/descuento-config:PUT",
]

const METHODS = "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS"

export function walkRoutes(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walkRoutes(p, acc)
    else if (name === "route.ts" || name === "route.js" || name === "route.tsx") acc.push(p)
  }
  return acc
}

/** Devuelve [{ method, source }] con el bloque de código de cada handler exportado. */
export function extractHandlers(src) {
  const re = new RegExp(
    `export\\s+(?:async\\s+function\\s+(${METHODS})\\b|function\\s+(${METHODS})\\b|const\\s+(${METHODS})\\s*=)`,
    "g",
  )
  const found = []
  let m
  while ((m = re.exec(src))) found.push({ method: m[1] || m[2] || m[3], start: m.index })
  return found.map((h, i) => ({ method: h.method, source: src.slice(h.start, found[i + 1]?.start ?? src.length) }))
}

/** Revisa un archivo. `rel` = ruta relativa a app/api sin /route.ts (p. ej. "pos/venta"). */
export function auditSource(rel, src) {
  const violations = []
  const handlers = extractHandlers(src)
  if (handlers.length === 0) {
    violations.push(`${rel}: sin handlers HTTP exportados reconocibles`)
  }
  for (const h of handlers) {
    if (!AUTH_GUARDS.some((g) => h.source.includes(g))) {
      violations.push(`${rel} ${h.method}: sin getAuthContext/withAuthAndTenant`)
    }
    if (SENSITIVE_HANDLERS.includes(`${rel}:${h.method}`) && !h.source.includes(PERMISO_GUARD)) {
      violations.push(`${rel} ${h.method}: handler sensible sin requirePermiso`)
    }
  }
  return violations
}

/**
 * Strings que cuentan como guard a nivel de archivo (no JWT de tenant).
 * Incluye helpers reales que el scanner histórico no veía.
 */
export const FILE_GUARD_PATTERNS = [
  "getAuthContext",
  "withAuthAndTenant",
  "getClaverAnalystContext",
  "getClaverAnalystEmpresaContext",
  "getStakeholderContext",
  "verifyCronAuth",
  "requireCronAuth",
  "authorizeCronRequest",
  "requireAutomationAdmin",
  "verifyAutomationRequest",
  "verifyPollAuth",
  "getAgentContext",
  "verifyWorkerSecret",
  "verifyDeviceKey",
  "guardAcademy",
]

/**
 * Rutas públicas legítimas: no deben exigir JWT de tenant.
 * `route` es la ruta relativa a app/api, sin /route.ts.
 */
export const PUBLIC_ROUTE_ALLOWLIST = [
  { route: "health", reason: "Liveness. El detalle extendido ya exige CRON_SECRET dentro del handler." },
  { route: "auth/login", reason: "Login emite el JWT; no puede exigirlo." },
  { route: "auth/signup", reason: "Alta pública de cuenta." },
  { route: "auth/register", reason: "Registro público (alias de signup)." },
  { route: "auth/google", reason: "OAuth Google de entrada." },
  { route: "auth/demo", reason: "Demo pública listada en RUTAS_PUBLICAS." },
  { route: "auth/forgot-password", reason: "Recupero de contraseña, sin sesión." },
  { route: "auth/reset-password", reason: "Reset con token de un solo uso en el body, no JWT de sesión." },
  { route: "auth/refresh", reason: "Renovación de sesión con refresh token." },
  { route: "auth/protheus", reason: "Login Protheus listado en RUTAS_PUBLICAS." },
  { route: "ai/onboarding", reason: "Onboarding público (RUTAS_PUBLICAS)." },
  { route: "ai/valor-rubro", reason: "Estimador público de rubro (RUTAS_PUBLICAS)." },
  { route: "analytics/track", reason: "Beacon de analytics (RUTAS_PUBLICAS)." },
  { route: "onboarding/industry-demo", reason: "Demo de industria bajo /api/onboarding (RUTAS_PUBLICAS)." },
  { route: "agenda-publica/[empresaId]", reason: "Reserva anónima de turnos acotada al empresaId de la URL (vitrina)." },
  { route: "menu-publico/[empresaId]", reason: "Carta QR de solo lectura. Middleware solo deja pasar GET." },
  { route: "hospitalidad/self-order", reason: "Stub 410. No lee ni escribe datos de tenant." },
  { route: "ecommerce/tienda", reason: "Vitrina pública de configuración de tienda." },
  { route: "ecommerce/tienda/[slug]", reason: "Vitrina pública por slug." },
  { route: "p/[token]", reason: "Presupuesto público con JWT de un solo uso en la URL (verificarTokenPresupuesto)." },
  { route: "p/[token]/aceptar", reason: "Aceptación del presupuesto con el mismo token de URL." },
  { route: "t/[token]", reason: "Turno público identificado por token de URL." },
  { route: "t/[token]/cancelar", reason: "Cancelación del turno con el mismo token de URL." },
  { route: "integrations/oauth/[provider]/callback", reason: "Callback OAuth; el state firmado (verifyOAuthState) ata el tenant." },
  { route: "agent-city/chat", reason: "Chat de demo del middleware /api/agent-city. No consulta datos de un tenant." },
  { route: "mercadopago/webhook", reason: "Webhook MP. Valida firma con validarFirmaWebhook." },
  { route: "delivery/pedidosya/webhook", reason: "Webhook PedidosYa. Secreto compartido (PEDIDOSYA_WEBHOOK_SECRET o WEBHOOK_SECRET)." },
  { route: "delivery/rappi/webhook", reason: "Webhook Rappi. Secreto compartido (RAPPI_WEBHOOK_SECRET o WEBHOOK_SECRET)." },
  { route: "automation/webhooks/inbound", reason: "Inbound n8n firmado con verifyAutomationRequest, no JWT de usuario." },
  { route: "webhooks/crm/provision", reason: "Provisión CRM con Bearer CLAVER_WEBHOOK_SECRET. Fail-closed si falta el secreto." },
  { route: "webhooks/mercadolibre/[empresaId]", reason: "Notificación ML. validarWebhookMercadoLibre (secreto o HMAC)." },
  { route: "webhooks/mercadopago", reason: "Webhook MP. validarFirmaWebhook." },
  { route: "webhooks/ops/vercel", reason: "Deploy hook. HMAC x-vercel-signature o Bearer (VERCEL_WEBHOOK_SECRET / WEBHOOK_SECRET)." },
  { route: "webhooks/shopify/[empresaId]", reason: "Webhook Shopify. validarFirmaWebhook (HMAC)." },
  { route: "webhooks/stripe", reason: "Webhook Stripe. verifyStripeSignature." },
  { route: "webhooks/telegram", reason: "Webhook Telegram. Header secret-token contra TELEGRAM_WEBHOOK_SECRET. Fail-closed en producción." },
  { route: "webhooks/tiendanube/[empresaId]", reason: "Webhook TiendaNube. validarFirmaWebhook." },
  { route: "webhooks/whatsapp", reason: "Webhook WhatsApp/Twilio. validarFirmaWebhook." },
]

/** Prefijos públicos enteros (el resto de la allowlist es exacta). */
export const PUBLIC_PREFIX_ALLOWLIST = [
  { prefix: "public/", reason: "Superficie pública (share token, vitrina, leads). No JWT de sesión." },
  { prefix: "oficios/publico/", reason: "Portal de oficio identificado por token en la URL." },
]

export function matchPublicAllowlist(rel) {
  const exact = PUBLIC_ROUTE_ALLOWLIST.find((item) => item.route === rel)
  if (exact) return exact
  const pref = PUBLIC_PREFIX_ALLOWLIST.find(
    (item) => rel === item.prefix.replace(/\/$/, "") || rel.startsWith(item.prefix),
  )
  if (!pref) return null
  return { route: rel, reason: pref.reason }
}

export function fileHasGuard(src) {
  return FILE_GUARD_PATTERNS.some((pattern) => src.includes(pattern))
}

/**
 * Clasifica una ruta.
 * public → allowlist (no cuenta como unguarded).
 * guarded → tiene un helper reconocido.
 * unguarded → privada sin guard. severity P0 (el gate falla).
 */
export function classifySource(rel, src) {
  const allow = matchPublicAllowlist(rel)
  if (allow) return { kind: "public", reason: allow.reason, severity: null }
  if (fileHasGuard(src)) return { kind: "guarded", reason: null, severity: null }
  return { kind: "unguarded", reason: null, severity: "P0" }
}

export function classifyApiRoutes(apiRoot = join(process.cwd(), "app", "api")) {
  const publicRoutes = []
  const guardedRoutes = []
  const unguardedRoutes = []
  const files = walkRoutes(apiRoot)
  for (const file of files) {
    const rel = relative(apiRoot, file).replace(/\\/g, "/").replace(/\/route\.(ts|tsx|js)$/, "")
    const src = readFileSync(file, "utf8")
    const classified = classifySource(rel, src)
    if (classified.kind === "public") publicRoutes.push({ route: rel, reason: classified.reason })
    else if (classified.kind === "guarded") guardedRoutes.push(rel)
    else unguardedRoutes.push({ route: rel, severity: classified.severity })
  }
  const p0p1Unguarded = unguardedRoutes.filter((item) => item.severity === "P0" || item.severity === "P1")
  return {
    scanned: files.length,
    publicAllowlisted: publicRoutes.length,
    guarded: guardedRoutes.length,
    unguardedPrivate: unguardedRoutes.length,
    p0p1Unguarded: p0p1Unguarded.length,
    publicRoutes,
    guardedRoutes,
    unguardedRoutes,
  }
}

export function auditGuardedRoutes(apiRoot = join(process.cwd(), "app", "api")) {
  const violations = []
  let scanned = 0
  for (const prefix of GUARDED_PREFIXES) {
    let files = []
    try {
      files = walkRoutes(join(apiRoot, prefix))
    } catch {
      continue
    }
    for (const file of files) {
      scanned++
      const rel = relative(apiRoot, file).replace(/\\/g, "/").replace(/\/route\.(ts|tsx|js)$/, "")
      violations.push(...auditSource(rel, readFileSync(file, "utf8")))
    }
  }
  // las rutas sensibles tienen que existir: si se renombran/borran, el gate avisa en vez de pasar en silencio
  for (const key of SENSITIVE_HANDLERS) {
    const [rel] = key.split(":")
    try {
      statSync(join(apiRoot, rel))
    } catch {
      violations.push(`${key}: ruta sensible inexistente (¿renombrada?)`)
    }
  }
  return { scanned, violations }
}
