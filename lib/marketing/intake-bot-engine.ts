import type { VentasConsultaTipo } from "@/lib/comercial/ventas-consulta-catalog"
import { CLAVER_BUNDLES, CLAVER_CORE, formatArs } from "@/lib/marketing/pricing-catalog"
import { CLAVER_PRECIOS_MENSUAL_ARS } from "@/lib/comercial/precios"

export const INTAKE_BOT_OPEN_EVENT = "claver:open-intake-bot"

export interface IntakeBotLink {
  label: string
  href: string
}

export interface IntakeBotReply {
  reply: string
  links?: IntakeBotLink[]
  suggestedTipo: VentasConsultaTipo
  suggestedRubro?: string
  openCaptureForm?: boolean
}

export interface QuickTopic {
  id: "rubros" | "precios" | "arca" | "contacto"
  label: string
  prompt: string
}

export const QUICK_TOPICS: QuickTopic[] = [
  {
    id: "rubros",
    label: "¿Sirve para mi rubro?",
    prompt: "¿Sirve para mi rubro? ¿Qué actividades cubre?",
  },
  {
    id: "precios",
    label: "Precios y cómo pagar",
    prompt: "¿Cuánto sale y cómo se paga?",
  },
  {
    id: "arca",
    label: "Factura electrónica ARCA",
    prompt: "¿Cómo funciona la factura electrónica AFIP / ARCA?",
  },
  {
    id: "contacto",
    label: "Hablar con un asesor / pedir demo",
    prompt: "Quiero hablar con un asesor o pedir una demo guiada",
  },
]

const EXACT_PUBLIC_PATHS = new Set([
  "/",
  "/software",
  "/demo",
  "/f",
  "/f/servicios",
  "/oficios",
  "/arca",
  "/peluqueria",
  "/claver",
])

/**
 * Muestra el bot público únicamente en la portada y landings comerciales de Claver.
 * Excluye explícitamente el ERP (/dashboard/*), Claver Cloud, cartas QR (/menu/*),
 * vidrieras de agencias (/agencia/*), auth (/login/*) y /holding.
 */
export function isPublicIntakeBotPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const clean = pathname.split("?")[0]?.replace(/\/+$/, "") || "/"
  if (EXACT_PUBLIC_PATHS.has(clean)) return true
  if (clean.startsWith("/demo/")) return true
  if (clean.startsWith("/claver/") && !clean.startsWith("/claver/agent-city/app")) return true
  return false
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
}

export function resolveIntakeBotReply(rawText: string): IntakeBotReply {
  const q = normalize(rawText)

  if (!q) {
    return {
      reply:
        "Contame de qué rubro es tu negocio o qué necesitás resolver y te respondo al instante o te comunico con nuestro equipo.",
      suggestedTipo: "contacto",
      openCaptureForm: true,
    }
  }

  // Concesionaria / agencia de autos / Mercado Libre Autos
  if (/(auto|autos|concesionaria|agencia|usados|vehiculo|infoauto|tasador|patente)/.test(q)) {
    return {
      reply:
        "Sí, tenemos módulo completo de Agencia / Concesionaria: flota en USD/ARS, publicación directa en Mercado Libre Autos, tasador de referencia y seguimiento por WhatsApp.",
      links: [
        { label: "Probar demo Concesionaria", href: "/demo/concesionaria" },
        { label: "Empezar 14 días gratis", href: "/login/register?activar=concesionaria" },
      ],
      suggestedTipo: "demo",
      suggestedRubro: "Concesionaria / Agencia de Autos",
    }
  }

  // Comercio / Kiosco / Almacén / Ferretería / POS / Fiado
  if (/(kiosco|almacen|ferreteria|mostrador|pos|fiado|libreta|supermercado|despensa)/.test(q)) {
    return {
      reply:
        `Para mostrador y comercio tenés POS rápido, stock, apertura/cierre de caja y libreta de fiado (desde ${formatArs(CLAVER_PRECIOS_MENSUAL_ARS.starter)}/mes + IVA, con 14 días de prueba gratis sin tarjeta).`,
      links: [
        { label: "Probar demo Mostrador", href: "/demo/ferreteria" },
        { label: "Empezar 14 días gratis", href: "/login/register?activar=pos.core" },
      ],
      suggestedTipo: "demo",
      suggestedRubro: "Comercio / Almacén / Ferretería",
    }
  }

  // Gimnasio / Club
  if (/(gimnasio|gym|club|socio|cuota|cuotas|membresia)/.test(q)) {
    return {
      reply:
        "Para Gimnasios y Clubes incluimos padrón de socios, semáforo de cuotas vencidas y cobro en caja sin vueltas.",
      links: [
        { label: "Probar demo Gimnasio", href: "/demo/gimnasio" },
        { label: "Empezar 14 días gratis", href: "/login/register?activar=gimnasio" },
      ],
      suggestedTipo: "demo",
      suggestedRubro: "Gimnasio / Club",
    }
  }

  // Oficios / Servicios
  if (/(oficio|servicios|presupuesto|sena|plomero|electricista|tecnico|aire|taller)/.test(q)) {
    return {
      reply:
        "Para Oficios y Servicios podés armar presupuestos en 3 opciones, enviar link al cliente, registrar la seña y seguir trabajos y saldos.",
      links: [
        { label: "Probar demo Oficios", href: "/demo/oficios" },
        { label: "Empezar gratis", href: "/login/register?activar=oficios" },
      ],
      suggestedTipo: "demo",
      suggestedRubro: "Oficios / Servicios",
    }
  }

  // Gastronomía / Bar / Restó
  if (/(bar|resto|restaurante|gastronomia|mesa|mesas|comanda|kds|carta qr)/.test(q)) {
    return {
      reply:
        "Para Gastronomía y Bar tenés mesas, comandas en pantalla de cocina (KDS), carta QR para clientes y cierre de caja por turno.",
      links: [
        { label: "Probar demo Gastronomía", href: "/demo/bar_restaurant" },
        { label: "Empezar 14 días gratis", href: "/login/register?activar=gastronomia" },
      ],
      suggestedTipo: "demo",
      suggestedRubro: "Gastronomía / Bar",
    }
  }

  // ONG REPROCANN
  if (/(reprocann|ong|cultivo|dispensa|paciente)/.test(q)) {
    return {
      reply:
        "Contamos con el módulo específico para ONG REPROCANN: registro de pacientes, cupos, lotes de cultivo y entregas trazables.",
      links: [
        { label: "Probar demo ONG REPROCANN", href: "/demo/ong_reprocann" },
        { label: "Empezar 14 días gratis", href: "/login/register?activar=ong_reprocann" },
      ],
      suggestedTipo: "demo",
      suggestedRubro: "ONG REPROCANN",
    }
  }

  // Precios / Planes / Compra / Mercado Pago
  if (/(precio|precios|sale|cuesta|cuanto|plan|planes|pagar|pago|mercado pago|anual|gratis|tarjeta)/.test(q)) {
    const omnicanal = CLAVER_BUNDLES.find((b) => b.id === "omnicanal")
    const omniTotal =
      CLAVER_CORE.priceMonthly +
      (omnicanal?.priceMonthly ?? CLAVER_PRECIOS_MENSUAL_ARS.omnicanalAddon)
    return {
      reply: `Precios transparentes en ARS + IVA (sin tarjeta para probar 14 días):\n• Plan Mostrador / POS: ${formatArs(CLAVER_PRECIOS_MENSUAL_ARS.starter)}/mes\n• Claver Core + Tu Rubro: ${formatArs(CLAVER_CORE.priceMonthly)}/mes (incluye Factura ARCA)\n• Omnicanal Argentina: ${formatArs(omniTotal)}/mes (incluye Mercado Libre y tienda web)\nEn pago anual tenés 2 meses gratis y pagás directo desde tu panel con Mercado Pago.`,
      links: [
        { label: "Ver planes en la página", href: "/#precios" },
        {
          label: "Crear cuenta e ir a pagar",
          href: "/login/register?activar=pos.core&next=/dashboard/mi-plan",
        },
      ],
      suggestedTipo: "contacto",
    }
  }

  // AFIP / ARCA / Factura electrónica
  if (/(afip|arca|factura|facturacion|cae|csr|certificado|contador|monotributo|responsable)/.test(q)) {
    return {
      reply:
        "Podés empezar hoy con ticket interno gratis y activar Factura A, B o C oficial con ARCA cuando la necesites: el sistema te genera el pedido CSR en 1 clic desde Configuración (sin usar consola ni OpenSSL), o podés pedir puesta en marcha asistida ($ 50.000 pago único + IVA).",
      links: [
        { label: "Ver planes con ARCA", href: "/#precios" },
        { label: "Probar demo ahora", href: "/demo" },
      ],
      suggestedTipo: "reunion",
    }
  }

  // Pregunta genérica sobre rubros
  if (/(rubro|actividad|sirve|modulos|incluye|cubre)/.test(q)) {
    return {
      reply:
        "Claver adapta sus pantallas a tu actividad sin mostrarte módulos de más: Comercio/Ferretería, Concesionaria de Autos, Oficios/Servicios, Gimnasios, Gastronomía, Talleres, Veterinarias, ONG REPROCANN y más. Elegí una demo o contame cuál es tu rubro.",
      links: [{ label: "Ver catálogo completo de demos", href: "/demo" }],
      suggestedTipo: "demo",
      openCaptureForm: true,
    }
  }

  // Pedidos explícitos de asesor / reunión / soporte / WhatsApp / hablar
  if (/(asesor|hablar|reunion|llamar|llamada|whatsapp|contacto|soporte|ayuda|problema|error|consulta)/.test(q)) {
    return {
      reply:
        "Perfecto. Dejame acá tu nombre, email y un breve detalle: tu consulta entra directo a nuestra bandeja y te respondemos por email o WhatsApp.",
      suggestedTipo: /reunion|llamar|llamada/.test(q) ? "reunion" : "contacto",
      openCaptureForm: true,
    }
  }

  // Fallback claro + derivación directa
  return {
    reply:
      "Recibido. Si querés, podés dejar tus datos acá abajo para que nuestro equipo analice exactamente tu caso y te responda por email o WhatsApp, o probar ya mismo una demo por rubro.",
    links: [
      { label: "Probar demo en vivo", href: "/demo" },
      { label: "Ver precios", href: "/#precios" },
    ],
    suggestedTipo: "contacto",
    openCaptureForm: true,
  }
}
