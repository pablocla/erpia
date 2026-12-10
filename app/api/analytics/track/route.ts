import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { trackPageView, trackFunnelStep, type FunnelId } from "@/lib/analytics/tracking-service"
import {
  getOwnerAlertChannelsStatus,
  isBotUserAgent,
  isPublicMarketingPath,
  notifyOwnerEvent,
  rememberAlertedSession,
} from "@/lib/ops/owner-live-alerts"

/**
 * POST /api/analytics/track
 * Receives pageview and funnel events from the client-side tracker.
 * No auth required — anonymous visitors must be tracked too.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { type, sessionId } = body

    if (!sessionId || typeof sessionId !== "string") {
      return NextResponse.json({ error: "sessionId requerido" }, { status: 400 })
    }

    if (type === "pageview") {
      const path = typeof body.path === "string" && body.path ? body.path : "/"
      const userAgent = request.headers.get("user-agent") ?? null
      await trackPageView({
        sessionId,
        empresaId: body.empresaId ?? null,
        usuarioId: body.usuarioId ?? null,
        path,
        referrer: body.referrer ?? null,
        userAgent,
        evento: "pageview",
        metadata: body.metadata ?? null,
      })

      const alertStatus = getOwnerAlertChannelsStatus()
      if (
        alertStatus.anyConfigured &&
        alertStatus.visitAlertsEnabled &&
        isPublicMarketingPath(path) &&
        !isBotUserAgent(userAgent) &&
        rememberAlertedSession(sessionId)
      ) {
        const count = await prisma.pageView
          .count({ where: { sessionId, evento: "pageview" } })
          .catch(() => 0)
        if (count <= 1) {
          const meta = (body.metadata ?? {}) as Record<string, unknown>
          const source =
            typeof meta.utm_source === "string" && meta.utm_source
              ? meta.utm_source
              : null
          void notifyOwnerEvent({
            kind: "new_visit",
            sessionId,
            path,
            referrer: body.referrer ?? null,
            source,
          }).catch(() => {})
        }
      }
      return NextResponse.json({ ok: true })
    }

    if (type === "duration") {
      await trackPageView({
        sessionId,
        path: body.path ?? "/",
        duracionMs: body.duracionMs ?? null,
        evento: "duration",
      })
      return NextResponse.json({ ok: true })
    }

    if (type === "funnel") {
      await trackFunnelStep({
        sessionId,
        empresaId: body.empresaId ?? null,
        usuarioId: body.usuarioId ?? null,
        funnelId: body.funnelId as FunnelId,
        stepName: body.stepName,
      })
      return NextResponse.json({ ok: true })
    }

    if (type === "event") {
      await trackPageView({
        sessionId,
        empresaId: body.empresaId ?? null,
        usuarioId: body.usuarioId ?? null,
        path: body.path ?? "/",
        evento: body.evento ?? "custom",
        metadata: body.metadata ?? null,
      })
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: "Tipo de evento no soportado" }, { status: 400 })
  } catch {
    return NextResponse.json({ error: "Error procesando evento" }, { status: 500 })
  }
}
