import { prisma } from "@/lib/prisma"
import { isBotUserAgent } from "@/lib/ops/owner-live-alerts"

export interface RawPageViewRow {
  sessionId: string
  path: string
  evento: string
  referrer?: string | null
  userAgent?: string | null
  duracionMs?: number | null
  empresaId?: number | null
  usuarioId?: number | null
  metadata?: Record<string, unknown> | null
  createdAt: Date | string
}

export interface VisitorInsights {
  resumen: {
    days: number
    visitorsToday: number
    visitorsPeriod: number
    visitorsPrev: number
    visitorsChangePct: number | null
    pageviewsPeriod: number
    clicksPeriod: number
    bounceRate: number
    avgDurationSec: number
  }
  topPages: { path: string; views: number; uniqueVisitors: number }[]
  topClicks: { label: string; path: string; href: string | null; clicks: number }[]
  topExitPages: { path: string; exits: number; exitPct: number; bounceExits: number }[]
  topSources: { source: string; sessions: number; pct: number }[]
  recentSessions: {
    sessionId: string
    startedAt: string
    lastSeenAt: string
    source: string
    entryPath: string
    exitPath: string
    steps: string[]
    clicks: string[]
    durationSec: number
    bounced: boolean
    isLoggedIn: boolean
  }[]
}

function normalizePath(path?: string | null): string {
  const p = (path || "/").trim()
  return p.startsWith("/") ? p : `/${p}`
}

function resolveTrafficSource(
  metadata: Record<string, unknown> | null | undefined,
  referrer: string | null | undefined,
): string {
  const utmSource = typeof metadata?.utm_source === "string" ? metadata.utm_source.trim() : ""
  if (utmSource) return utmSource
  const ref = (referrer ?? "").trim()
  if (!ref) return "Directo"
  try {
    const host = new URL(ref).hostname.replace(/^www\./, "").toLowerCase()
    if (!host || host === "claver.com.ar" || host === "localhost") return "Directo"
    if (host.includes("google.")) return "Google"
    if (host.includes("instagram.") || host.includes("l.instagram.")) return "Instagram"
    if (host.includes("facebook.") || host.includes("fb.")) return "Facebook"
    if (host.includes("tiktok.")) return "TikTok"
    if (host.includes("youtube.")) return "YouTube"
    return host
  } catch {
    return "Directo"
  }
}

export function buildVisitorInsightsFromRows(
  rows: RawPageViewRow[],
  prevVisitorsCount = 0,
  days = 7,
  nowMs = Date.now(),
): VisitorInsights {
  const filtered = rows
    .filter((r) => !isBotUserAgent(r.userAgent) && !normalizePath(r.path).startsWith("/claver-cloud"))
    .map((r) => ({
      ...r,
      normPath: normalizePath(r.path),
      ts: new Date(r.createdAt).getTime(),
      iso: new Date(r.createdAt).toISOString(),
    }))
    .sort((a, b) => a.ts - b.ts)

  const todayCutoff = nowMs - 24 * 60 * 60 * 1000
  const pageMap = new Map<string, { views: number; sessions: Set<string> }>()
  const clickMap = new Map<string, { label: string; path: string; href: string | null; clicks: number }>()
  const sessionMap = new Map<
    string,
    {
      startedTs: number
      lastTs: number
      startedAt: string
      lastSeenAt: string
      source: string
      entryPath: string | null
      exitPath: string | null
      steps: string[]
      clicks: string[]
      durationMs: number
      isLoggedIn: boolean
      pageviewCount: number
    }
  >()

  let pageviewsPeriod = 0
  let clicksPeriod = 0
  let durationSum = 0
  let durationCount = 0

  for (const r of filtered) {
    let sess = sessionMap.get(r.sessionId)
    if (!sess) {
      sess = {
        startedTs: r.ts,
        lastTs: r.ts,
        startedAt: r.iso,
        lastSeenAt: r.iso,
        source: resolveTrafficSource(r.metadata, r.referrer),
        entryPath: null,
        exitPath: null,
        steps: [],
        clicks: [],
        durationMs: 0,
        isLoggedIn: Boolean(r.usuarioId || r.empresaId),
        pageviewCount: 0,
      }
      sessionMap.set(r.sessionId, sess)
    } else {
      sess.lastTs = r.ts
      sess.lastSeenAt = r.iso
      if (r.usuarioId || r.empresaId) sess.isLoggedIn = true
      if (sess.source === "Directo") {
        const candidate = resolveTrafficSource(r.metadata, r.referrer)
        if (candidate !== "Directo") sess.source = candidate
      }
    }

    if (r.evento === "pageview") {
      pageviewsPeriod++
      sess.pageviewCount++
      if (!sess.entryPath) sess.entryPath = r.normPath
      sess.exitPath = r.normPath
      if (sess.steps[sess.steps.length - 1] !== r.normPath && sess.steps.length < 10) {
        sess.steps.push(r.normPath)
      }

      const pg = pageMap.get(r.normPath) ?? { views: 0, sessions: new Set<string>() }
      pg.views++
      pg.sessions.add(r.sessionId)
      pageMap.set(r.normPath, pg)
    } else if (r.evento === "duration" && typeof r.duracionMs === "number" && r.duracionMs > 0) {
      const clamped = Math.min(r.duracionMs, 30 * 60 * 1000)
      durationSum += clamped
      durationCount++
      sess.durationMs += clamped
    } else if (r.evento === "click") {
      clicksPeriod++
      const label =
        typeof r.metadata?.label === "string" && r.metadata.label.trim()
          ? r.metadata.label.trim().slice(0, 60)
          : r.normPath
      const href = typeof r.metadata?.href === "string" ? r.metadata.href : null
      if (!sess.clicks.includes(label) && sess.clicks.length < 8) {
        sess.clicks.push(label)
      }
      const key = `${r.normPath}::${label}`
      const cur = clickMap.get(key) ?? { label, path: r.normPath, href, clicks: 0 }
      cur.clicks++
      clickMap.set(key, cur)
    }
  }

  const allSessions = [...sessionMap.entries()].filter(([, s]) => s.pageviewCount > 0)
  const visitorsPeriod = allSessions.length
  const visitorsToday = allSessions.filter(([, s]) => s.lastTs >= todayCutoff).length
  const bounceCount = allSessions.filter(([, s]) => s.pageviewCount === 1).length
  const bounceRate = visitorsPeriod > 0 ? Math.round((bounceCount / visitorsPeriod) * 100) : 0
  const avgDurationSec = durationCount > 0 ? Math.round(durationSum / durationCount / 1000) : 0
  const visitorsChangePct =
    prevVisitorsCount > 0
      ? Math.round(((visitorsPeriod - prevVisitorsCount) / prevVisitorsCount) * 100)
      : null

  // Exit pages ("donde se van")
  const exitMap = new Map<string, { exits: number; bounceExits: number }>()
  const sourceMap = new Map<string, number>()

  for (const [, s] of allSessions) {
    if (s.exitPath) {
      const ex = exitMap.get(s.exitPath) ?? { exits: 0, bounceExits: 0 }
      ex.exits++
      if (s.pageviewCount === 1) ex.bounceExits++
      exitMap.set(s.exitPath, ex)
    }
    sourceMap.set(s.source, (sourceMap.get(s.source) ?? 0) + 1)
  }

  const topPages = [...pageMap.entries()]
    .map(([path, v]) => ({ path, views: v.views, uniqueVisitors: v.sessions.size }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 8)

  const topClicks = [...clickMap.values()]
    .sort((a, b) => b.clicks - a.clicks)
    .slice(0, 10)

  const topExitPages = [...exitMap.entries()]
    .map(([path, v]) => ({
      path,
      exits: v.exits,
      exitPct: visitorsPeriod > 0 ? Math.round((v.exits / visitorsPeriod) * 100) : 0,
      bounceExits: v.bounceExits,
    }))
    .sort((a, b) => b.exits - a.exits)
    .slice(0, 8)

  const topSources = [...sourceMap.entries()]
    .map(([source, sessions]) => ({
      source,
      sessions,
      pct: visitorsPeriod > 0 ? Math.round((sessions / visitorsPeriod) * 100) : 0,
    }))
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 6)

  const recentSessions = allSessions
    .map(([sessionId, s]) => ({
      sessionId,
      startedAt: s.startedAt,
      lastSeenAt: s.lastSeenAt,
      source: s.source,
      entryPath: s.entryPath ?? "/",
      exitPath: s.exitPath ?? "/",
      steps: s.steps,
      clicks: s.clicks,
      durationSec: Math.round(s.durationMs / 1000),
      bounced: s.pageviewCount === 1,
      isLoggedIn: s.isLoggedIn,
    }))
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .slice(0, 12)

  return {
    resumen: {
      days,
      visitorsToday,
      visitorsPeriod,
      visitorsPrev: prevVisitorsCount,
      visitorsChangePct,
      pageviewsPeriod,
      clicksPeriod,
      bounceRate,
      avgDurationSec,
    },
    topPages,
    topClicks,
    topExitPages,
    topSources,
    recentSessions,
  }
}

export async function getVisitorInsights(days = 7): Promise<VisitorInsights> {
  const now = Date.now()
  const since = new Date(now - days * 24 * 60 * 60 * 1000)
  const sincePrev = new Date(now - days * 2 * 24 * 60 * 60 * 1000)

  const [rows, prevSessions] = await Promise.all([
    prisma.pageView.findMany({
      where: {
        createdAt: { gte: since },
        NOT: { path: { startsWith: "/claver-cloud" } },
      },
      orderBy: { createdAt: "asc" },
      take: 2500,
      select: {
        sessionId: true,
        path: true,
        evento: true,
        referrer: true,
        userAgent: true,
        duracionMs: true,
        empresaId: true,
        usuarioId: true,
        metadata: true,
        createdAt: true,
      },
    }),
    prisma.pageView.groupBy({
      by: ["sessionId"],
      where: {
        createdAt: { gte: sincePrev, lt: since },
        evento: "pageview",
        NOT: { path: { startsWith: "/claver-cloud" } },
      },
    }),
  ])

  return buildVisitorInsightsFromRows(
    rows as RawPageViewRow[],
    prevSessions.length,
    days,
    now,
  )
}
