import crypto from "crypto"
import { prisma } from "@/lib/prisma"
import { getSiteUrl } from "@/lib/marketing/landing-seo"
import { getOfertaEmpresa } from "@/lib/comercial/ofertas-comerciales"
import { aplicarPisoPrecioSuscripcion } from "@/lib/comercial/precio-minimo"
import {
  CLAVER_PRECIOS_MENSUAL_ARS,
  PRECIO_MINIMO_SUSCRIPCION_ARS,
  calcularMontoConIva,
} from "@/lib/comercial/precios"
import { getMpAccessToken, isMpMockMode } from "@/lib/config/env"

function mpToken() {
  return getMpAccessToken()
}
function mpMock() {
  return isMpMockMode()
}

export interface CreateSubscriptionParams {
  empresaId: number
  planName: string
  priceArs: number
  payerEmail: string
  sku?: string
  billingCycle?: "monthly" | "annual"
}

interface MpPreapprovalResponse {
  id: string
  init_point?: string
  status?: string
}

export async function createMercadoPagoSubscription(params: CreateSubscriptionParams) {
  const isAnnual = params.billingCycle === "annual"
  const externalRef = `claver-empresa-${params.empresaId}-sku-${params.sku ?? "plan"}${isAnnual ? "-annual" : ""}`
  const priceNetoArs = aplicarPisoPrecioSuscripcion(params.priceArs)
  if (priceNetoArs <= 0) {
    throw new Error(
      `Monto de suscripción inválido (mínimo $${PRECIO_MINIMO_SUSCRIPCION_ARS.toLocaleString("es-AR")} o plan gratis por otro flujo)`,
    )
  }
  const transactionAmountConIva = calcularMontoConIva(priceNetoArs)

  if (mpMock()) {
    // Oleada 0: en production no se simula cobro salvo FORCE_MOCK_MP_PROD=true
    if (
      process.env.NODE_ENV === "production" &&
      process.env.FORCE_MOCK_MP_PROD !== "true"
    ) {
      throw new Error(
        "Mercado Pago no está configurado en producción (MP_ACCESS_TOKEN). " +
          "No se puede simular cobro. Configurá el token en Vercel Environment Variables.",
      )
    }
    const mockSubscriptionId = `mp_sub_${Date.now()}`
    await prisma.empresa.update({
      where: { id: params.empresaId },
      data: {
        mpSubscriptionId: mockSubscriptionId,
        mpSubscriptionStatus: "pending",
      },
    })
    return {
      id: mockSubscriptionId,
      init_point: `${getSiteUrl()}/dashboard/apps?mp_mock=1&ref=${mockSubscriptionId}`,
      status: "pending",
      mock: true,
    }
  }

  const siteUrl = getSiteUrl()
  const response = await fetch("https://api.mercadopago.com/preapproval", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${mpToken()}`,
    },
    body: JSON.stringify({
      reason: params.planName,
      external_reference: externalRef,
      payer_email: params.payerEmail,
      auto_recurring: {
        frequency: isAnnual ? 12 : 1,
        frequency_type: "months",
        transaction_amount: transactionAmountConIva,
        currency_id: "ARS",
      },
      back_url: siteUrl.includes("localhost") 
        ? `https://claver.com.ar/dashboard/apps?subscription=ok`
        : `${siteUrl}/dashboard/apps?subscription=ok`,
      status: "pending",
    }),
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`Mercado Pago preapproval error: ${errText}`)
  }

  const data = (await response.json()) as MpPreapprovalResponse

  await prisma.empresa.update({
    where: { id: params.empresaId },
    data: {
      mpSubscriptionId: data.id,
      mpSubscriptionStatus: data.status ?? "pending",
    },
  })

  import("@/lib/ops/owner-live-alerts").then(({ notifyOwnerEvent }) => {
    void notifyOwnerEvent({
      kind: "mp_checkout",
      empresaId: params.empresaId,
      payerEmail: params.payerEmail,
      planName: params.planName,
      amountConIvaArs: transactionAmountConIva,
      mpSubscriptionId: data.id,
    }).catch(() => {})
  })

  return {
    id: data.id,
    init_point: data.init_point,
    status: data.status ?? "pending",
    mock: false,
  }
}

/** Consulta MP y actualiza estado — útil en local sin webhook. */
export async function syncMercadoPagoSubscription(empresaId: number) {
  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { mpSubscriptionId: true, mpSubscriptionStatus: true },
  })

  if (!empresa?.mpSubscriptionId) {
    return { synced: false, reason: "no_subscription_id", status: empresa?.mpSubscriptionStatus ?? null }
  }

  if (mpMock()) {
    return { synced: false, reason: "mock_mode", status: empresa.mpSubscriptionStatus }
  }

  const res = await fetch(`https://api.mercadopago.com/preapproval/${empresa.mpSubscriptionId}`, {
    headers: { Authorization: `Bearer ${mpToken()}` },
  })

  if (!res.ok) {
    const errText = await res.text()
    return { synced: false, reason: "mp_error", error: errText, status: empresa.mpSubscriptionStatus }
  }

  const detail = (await res.json()) as { status?: string }
  const status = detail.status ?? empresa.mpSubscriptionStatus ?? "pending"

  await prisma.empresa.update({
    where: { id: empresaId },
    data: { mpSubscriptionStatus: status },
  })

  if (status === "authorized") {
    await activarSuscripcionPagada(empresaId)
  }

  return { synced: true, status, authorized: status === "authorized" }
}

export async function cancelMercadoPagoSubscription(empresaId: number) {
  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { mpSubscriptionId: true },
  })

  if (!empresa?.mpSubscriptionId) {
    throw new Error("La empresa no tiene una suscripción activa de MercadoPago")
  }

  if (!mpMock()) {
    await fetch(`https://api.mercadopago.com/preapproval/${empresa.mpSubscriptionId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${mpToken()}`,
      },
      body: JSON.stringify({ status: "cancelled" }),
    })
  }

  await prisma.empresa.update({
    where: { id: empresaId },
    data: { mpSubscriptionStatus: "cancelled" },
  })

  return { success: true }
}

export async function handleMercadoPagoWebhook(payload: {
  id?: string | number
  type?: string
  data?: { id?: string }
  action?: string
}) {
  // Pagos one-shot de deudores (fiado/cxc) — además de /api/mercadopago/webhook
  if ((payload.type === "payment" || payload.action?.includes("payment")) && payload.data?.id) {
    const paymentId = String(payload.data.id)
    try {
      const { confirmarPagoEspecialistaDesdeMp } = await import(
        "@/lib/servicios-especialista/especialista-service"
      )
      const especialista = await confirmarPagoEspecialistaDesdeMp(paymentId)
      if (especialista) {
        return { received: true, kind: "especialista" as const }
      }
    } catch (err) {
      console.warn("[MP webhook] especialista:", err)
    }
    const configs = await prisma.mercadoPagoConfig.findMany({ where: { activo: true } })
    for (const config of configs) {
      try {
        const { procesarWebhookMP } = await import("@/lib/mercadopago/mercadopago-service")
        await procesarWebhookMP(config.empresaId, paymentId)
        break
      } catch {
        continue
      }
    }
    return { received: true, kind: "payment" as const }
  }

  if (payload.type === "subscription_preapproval" && payload.data?.id) {
    const subId = String(payload.data.id)
    let status = "updated"
    let externalReference: string | undefined
    let montoCobradoConIva: number | undefined

    if (!mpMock()) {
      const res = await fetch(`https://api.mercadopago.com/preapproval/${subId}`, {
        headers: { Authorization: `Bearer ${mpToken()}` },
      })
      if (res.ok) {
        const detail = (await res.json()) as {
          status?: string
          external_reference?: string
          auto_recurring?: { transaction_amount?: number }
        }
        status = detail.status ?? status
        externalReference = detail.external_reference
        const amt = Number(detail.auto_recurring?.transaction_amount)
        if (Number.isFinite(amt) && amt > 0) montoCobradoConIva = amt
      }
    } else if (payload.action === "created") {
      status = "authorized"
    }

    let empresa = await prisma.empresa.findFirst({
      where: { mpSubscriptionId: subId },
    })

    // Fallback resiliente si el webhook llega antes de persistir mpSubscriptionId
    if (!empresa && externalReference) {
      const parsedId = empresaIdDesdeExternalRef(externalReference)
      if (parsedId) {
        empresa = await prisma.empresa.findUnique({ where: { id: parsedId } })
      }
    }

    if (empresa) {
      const eventKey =
        payload.id != null ? String(payload.id) : `${subId}:${status}:${payload.action ?? "updated"}`

      const existingWebhook = await prisma.parametroFiscal.findUnique({
        where: {
          empresaId_clave_pais: {
            empresaId: empresa.id,
            clave: "mp_wh_ultimo_evento",
            pais: "AR",
          },
        },
      })
      if (
        existingWebhook?.descripcion === eventKey ||
        (empresa.mpSubscriptionStatus === status &&
          (status === "authorized" || status === "cancelled"))
      ) {
        return { received: true, deduplicated: true as const }
      }

      await prisma.parametroFiscal.upsert({
        where: {
          empresaId_clave_pais: {
            empresaId: empresa.id,
            clave: "mp_wh_ultimo_evento",
            pais: "AR",
          },
        },
        update: { descripcion: eventKey },
        create: {
          empresaId: empresa.id,
          clave: "mp_wh_ultimo_evento",
          valor: 1,
          descripcion: eventKey,
          categoria: "comercial",
          pais: "AR",
        },
      })

      await prisma.empresa.update({
        where: { id: empresa.id },
        data: {
          mpSubscriptionId: subId,
          mpSubscriptionStatus: status,
        },
      })

      if (status === "authorized") {
        await activarSuscripcionPagada(
          empresa.id,
          externalReference ? skusDesdeExternalRef(externalReference) : undefined,
          montoCobradoConIva
            ? { montoFacturaNeto: Math.round((montoCobradoConIva / 1.21) * 100) / 100 }
            : undefined,
        )
      } else if (status === "paused") {
        await manejarPausaSuscripcionConGracia(empresa.id, empresa.email)
      } else if (status === "cancelled") {
        await desactivarSuscripcionPagada(empresa.id)
      }
    }
  }

  return { received: true }
}

function empresaIdDesdeExternalRef(ref: string | null | undefined): number | null {
  if (!ref) return null
  const match = /^claver-empresa-(\d+)(?:-|$)/.exec(ref.trim())
  if (!match) return null
  const id = Number(match[1])
  return Number.isInteger(id) && id > 0 ? id : null
}

function skusDesdeExternalRef(ref: string | null | undefined): string[] {
  if (!ref) return []
  const marker = "-sku-"
  const idx = ref.indexOf(marker)
  if (idx < 0) return []
  const raw = ref.slice(idx + marker.length).replace(/-annual$/, "")
  return raw.split("+").map((s) => s.trim()).filter(Boolean)
}

/** Extiende vigencia de módulos pagos tras confirmación MP (o crédito partner). */
export async function activarSuscripcionPagada(
  empresaId: number,
  skusExplicitos?: string[],
  opts?: {
    /** Crédito interno / canjes: no genera comisiones (no hubo cash de cliente) */
    skipComisiones?: boolean
    montoOverride?: number
    /** G-02: neto cobrado por MP para la factura al suscriptor (anual incluido) */
    montoFacturaNeto?: number
  },
) {
  const oferta = await getOfertaEmpresa(empresaId)
  const skus =
    skusExplicitos?.length
      ? skusExplicitos
      : oferta.monetizar.length > 0
        ? oferta.monetizar
        : ["core.claver"]

  for (const sku of skus) {
    await prisma.suscripcionModulo.upsert({
      where: { empresaId_sku: { empresaId, sku } },
      update: { activo: true, vigenciaHasta: null },
      create: { empresaId, sku, activo: true, vigenciaHasta: null },
    })
  }

  await prisma.parametroFiscal.upsert({
    where: {
      empresaId_clave_pais: { empresaId, clave: "mp_ultimo_pago", pais: "AR" },
    },
    update: { descripcion: new Date().toISOString() },
    create: {
      empresaId,
      clave: "mp_ultimo_pago",
      valor: 1,
      descripcion: new Date().toISOString(),
      categoria: "comercial",
      pais: "AR",
    },
  })

  await prisma.parametroFiscal.deleteMany({
    where: { empresaId, clave: "billing_grace_until", pais: "AR" },
  })

  // Growth loop solo con pago real (MP/mock cash)
  if (!opts?.skipComisiones) {
    try {
      const { onSuscripcionPagada } = await import("@/lib/billing/facturacion-suscripcion")
      await onSuscripcionPagada({
        empresaId,
        skus,
        montoOverride: opts?.montoOverride,
        montoFacturaNeto: opts?.montoFacturaNeto,
      })
    } catch (err) {
      console.warn("[billing] comisiones afiliado no aplicadas:", err)
    }

    const valueArs =
      opts?.montoOverride ?? oferta.precioPackArs ?? CLAVER_PRECIOS_MENSUAL_ARS.pro
    const eventId = `mp-sub-${empresaId}-${new Date().toISOString().slice(0, 10)}`
    void enviarEventoPurchaseMetaCapi({ empresaId, valueArs, eventId })
  }
}

async function enviarEventoPurchaseMetaCapi(params: {
  empresaId: number
  valueArs: number
  eventId: string
}) {
  const pixelId = process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID
  const token = process.env.META_CAPI_ACCESS_TOKEN
  if (!pixelId || !token) return

  try {
    const empresa = await prisma.empresa.findUnique({
      where: { id: params.empresaId },
      select: { email: true },
    })
    const userData: Record<string, unknown> = {
      external_id: [crypto.createHash("sha256").update(String(params.empresaId)).digest("hex")],
    }
    if (empresa?.email) {
      userData.em = [crypto.createHash("sha256").update(empresa.email.trim().toLowerCase()).digest("hex")]
    }

    await fetch(`https://graph.facebook.com/v20.0/${pixelId}/events?access_token=${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [
          {
            event_name: "Purchase",
            event_time: Math.floor(Date.now() / 1000),
            event_id: params.eventId,
            action_source: "website",
            user_data: userData,
            custom_data: {
              currency: "ARS",
              value: params.valueArs,
            },
          },
        ],
      }),
    })
  } catch (err) {
    console.warn("[Meta CAPI] No se pudo enviar Purchase:", err)
  }
}

const DUNNING_GRACE_DAYS = 5

/** Otorga 5 días de gracia ante pausa de cobro en MP antes de suspender módulos. */
export async function manejarPausaSuscripcionConGracia(
  empresaId: number,
  email?: string | null,
) {
  const now = new Date()
  const existing = await prisma.parametroFiscal.findUnique({
    where: {
      empresaId_clave_pais: {
        empresaId,
        clave: "billing_grace_until",
        pais: "AR",
      },
    },
  })

  const existingDate = existing?.descripcion ? new Date(existing.descripcion) : null
  if (existingDate && !Number.isNaN(existingDate.getTime()) && existingDate <= now) {
    await desactivarSuscripcionPagada(empresaId)
    return { inGrace: false as const, graceUntil: existingDate.toISOString() }
  }

  const graceUntil =
    existingDate && !Number.isNaN(existingDate.getTime())
      ? existingDate
      : new Date(now.getTime() + DUNNING_GRACE_DAYS * 24 * 60 * 60 * 1000)

  await prisma.parametroFiscal.upsert({
    where: {
      empresaId_clave_pais: {
        empresaId,
        clave: "billing_grace_until",
        pais: "AR",
      },
    },
    update: { descripcion: graceUntil.toISOString() },
    create: {
      empresaId,
      clave: "billing_grace_until",
      valor: DUNNING_GRACE_DAYS,
      descripcion: graceUntil.toISOString(),
      categoria: "comercial",
      pais: "AR",
    },
  })

  const oferta = await getOfertaEmpresa(empresaId)
  const skus = oferta.monetizar.length > 0 ? oferta.monetizar : ["core.claver"]
  for (const sku of skus) {
    await prisma.suscripcionModulo.updateMany({
      where: { empresaId, sku },
      data: { vigenciaHasta: graceUntil },
    })
  }

  if (email) {
    try {
      const { emailService } = await import("@/lib/email/email-service")
      if (emailService.isConfigured()) {
        await emailService.enviar({
          to: email,
          subject: "Aviso de cobro pausado en tu suscripción Claver (5 días de gracia)",
          html: `<p>Detectamos una pausa en el débito de tu suscripción de Mercado Pago.</p><p>Tenés <strong>${DUNNING_GRACE_DAYS} días de gracia</strong> (hasta el ${graceUntil.toLocaleDateString("es-AR")}) para regularizar el medio de pago desde <strong>Mi plan</strong> sin perder acceso.</p>`,
        })
      }
    } catch (err) {
      console.warn("[billing] no se pudo enviar aviso dunning:", err)
    }
  }

  return { inGrace: true as const, graceUntil: graceUntil.toISOString() }
}

/** Revoca vigencia de módulos pagos tras cancelación o gracia vencida en MP */
export async function desactivarSuscripcionPagada(empresaId: number) {
  const oferta = await getOfertaEmpresa(empresaId)
  const skus = oferta.monetizar.length > 0 ? oferta.monetizar : ["core.claver"]

  for (const sku of skus) {
    await prisma.suscripcionModulo.updateMany({
      where: { empresaId, sku },
      data: { vigenciaHasta: new Date() },
    })
  }
}

export { skusDesdeExternalRef, empresaIdDesdeExternalRef }