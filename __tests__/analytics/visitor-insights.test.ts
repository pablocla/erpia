import { describe, it, expect, vi, afterEach } from "vitest"
import { buildVisitorInsightsFromRows } from "@/lib/analytics/visitor-insights"
import {
  getOwnerAlertChannelsStatus,
  isBotUserAgent,
  isPublicMarketingPath,
  notifyOwnerEvent,
} from "@/lib/ops/owner-live-alerts"

describe("owner-live-alerts", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it("identifica bots y excluye rutas internas /claver-cloud", () => {
    expect(isBotUserAgent("Googlebot/2.1 (+http://www.google.com/bot.html)")).toBe(true)
    expect(isBotUserAgent("vercel-screenshot/1.0")).toBe(true)
    expect(
      isBotUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
      ),
    ).toBe(false)

    expect(isPublicMarketingPath("/")).toBe(true)
    expect(isPublicMarketingPath("/tasar")).toBe(true)
    expect(isPublicMarketingPath("/claver-cloud")).toBe(false)
    expect(isPublicMarketingPath("/dashboard/pos")).toBe(false)
  })

  it("no rompe si faltan variables de Telegram/Email y reporta estado honesto", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "")
    vi.stubEnv("TELEGRAM_OWNER_CHAT_ID", "")
    vi.stubEnv("RESEND_API_KEY", "")
    vi.stubEnv("SMTP_HOST", "")

    const status = getOwnerAlertChannelsStatus()
    expect(status.anyConfigured).toBe(false)
    expect(status.telegramConfigured).toBe(false)
    expect(status.emailConfigured).toBe(false)

    const res = await notifyOwnerEvent({
      kind: "new_visit",
      sessionId: "s-1",
      path: "/tasar",
    })
    expect(res).toEqual({ sent: false, telegram: false, email: false })
  })

  it("envía alerta por Telegram cuando están las variables configuradas", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot123:ABC")
    vi.stubEnv("TELEGRAM_OWNER_CHAT_ID", "99887766")
    vi.stubEnv("RESEND_API_KEY", "")

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal("fetch", fetchMock)

    const res = await notifyOwnerEvent({
      kind: "mp_checkout",
      empresaId: 42,
      payerEmail: "dueno@negocio.com",
      planName: "Claver Pro",
      amountConIvaArs: 60379,
      mpSubscriptionId: "preapproval-1",
    })

    expect(res.sent).toBe(true)
    expect(res.telegram).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain("https://api.telegram.org/botbot123:ABC/sendMessage")
  })
})

describe("buildVisitorInsightsFromRows", () => {
  it("calcula entradas, clicks, páginas de salida, rebote y recorre sesiones ignorando bots y /claver-cloud", () => {
    const now = new Date("2026-12-10T15:00:00Z").getTime()
    const insights = buildVisitorInsightsFromRows(
      [
        // Sesión 1: entra desde Instagram a /, clickea Probar demo, va a /demo/bar_restaurant y sale en /login/register
        {
          sessionId: "s1",
          path: "/",
          evento: "pageview",
          referrer: "https://l.instagram.com/",
          userAgent: "Mozilla/5.0 Chrome/125",
          metadata: { utm_source: "instagram" },
          createdAt: new Date(now - 3600_000),
        },
        {
          sessionId: "s1",
          path: "/",
          evento: "click",
          userAgent: "Mozilla/5.0 Chrome/125",
          metadata: { label: "Probar demo gratis", href: "/demo" },
          createdAt: new Date(now - 3550_000),
        },
        {
          sessionId: "s1",
          path: "/demo/bar_restaurant",
          evento: "pageview",
          userAgent: "Mozilla/5.0 Chrome/125",
          createdAt: new Date(now - 3400_000),
        },
        {
          sessionId: "s1",
          path: "/login/register",
          evento: "pageview",
          userAgent: "Mozilla/5.0 Chrome/125",
          createdAt: new Date(now - 3200_000),
        },
        {
          sessionId: "s1",
          path: "/login/register",
          evento: "duration",
          duracionMs: 45_000,
          userAgent: "Mozilla/5.0 Chrome/125",
          createdAt: new Date(now - 3100_000),
        },
        // Sesión 2: rebote directo en /tasar desde Google
        {
          sessionId: "s2",
          path: "/tasar",
          evento: "pageview",
          referrer: "https://www.google.com/",
          userAgent: "Mozilla/5.0 Mobile Safari",
          createdAt: new Date(now - 1800_000),
        },
        // Bot: debe ignorarse por completo
        {
          sessionId: "s-bot",
          path: "/",
          evento: "pageview",
          userAgent: "Googlebot/2.1",
          createdAt: new Date(now - 900_000),
        },
        // Admin Claver Cloud: debe ignorarse por completo
        {
          sessionId: "s-admin",
          path: "/claver-cloud/billing",
          evento: "pageview",
          userAgent: "Mozilla/5.0 Chrome/125",
          createdAt: new Date(now - 600_000),
        },
      ],
      1,
      7,
      now,
    )

    expect(insights.resumen.visitorsPeriod).toBe(2)
    expect(insights.resumen.visitorsToday).toBe(2)
    expect(insights.resumen.visitorsChangePct).toBe(100)
    expect(insights.resumen.pageviewsPeriod).toBe(4)
    expect(insights.resumen.clicksPeriod).toBe(1)
    expect(insights.resumen.bounceRate).toBe(50)
    expect(insights.resumen.avgDurationSec).toBe(45)

    expect(insights.topClicks[0]).toEqual({
      label: "Probar demo gratis",
      path: "/",
      href: "/demo",
      clicks: 1,
    })

    expect(insights.topExitPages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "/login/register", exits: 1, bounceExits: 0 }),
        expect.objectContaining({ path: "/tasar", exits: 1, bounceExits: 1 }),
      ]),
    )

    expect(insights.topSources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "instagram", sessions: 1 }),
        expect.objectContaining({ source: "Google", sessions: 1 }),
      ]),
    )

    expect(insights.recentSessions[0].sessionId).toBe("s2")
    expect(insights.recentSessions[1].steps).toEqual(["/", "/demo/bar_restaurant", "/login/register"])
    expect(insights.recentSessions[1].exitPath).toBe("/login/register")
  })
})
