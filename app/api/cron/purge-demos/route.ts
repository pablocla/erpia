import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireCronAuth } from "@/lib/auth/cron-guard"
import { recordPlatformEvent } from "@/lib/ops/platform-events"

export const maxDuration = 60
export const dynamic = "force-dynamic"

const DEMO_TTL_HOURS = 24
const MAX_PURGE_PER_RUN = 15

/**
 * GET /api/cron/purge-demos
 * Desactiva/limpia empresas demo efímeras (demo-*@claver.com.ar) con > 24 h
 * para evitar acumulación en DB al recibir tráfico de Ads.
 */
export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) {
    void recordPlatformEvent({
      severity: "sev2",
      source: "cron",
      code: "CRON_UNAUTHORIZED",
      message: "Intento no autorizado a /api/cron/purge-demos",
    })
    return denied
  }

  const cutoff = new Date(Date.now() - DEMO_TTL_HOURS * 60 * 60 * 1000)

  const stale = await prisma.empresa.findMany({
    where: {
      isPrewarmedDemo: false,
      email: { startsWith: "demo-", endsWith: "@claver.com.ar" },
      createdAt: { lt: cutoff },
    },
    select: { id: true, email: true },
    orderBy: { createdAt: "asc" },
    take: MAX_PURGE_PER_RUN,
  })

  let purged = 0
  let skipped = 0

  for (const emp of stale) {
    try {
      await prisma.empresa.delete({ where: { id: emp.id } })
      purged++
    } catch {
      // Si hay relaciones sin cascade, la marcamos como expirada/inactiva para no volver a escanearla
      try {
        await prisma.empresa.update({
          where: { id: emp.id },
          data: { email: `archived-${emp.id}@demo.invalid` },
        })
      } catch {
        // noop
      }
      skipped++
    }
  }

  return NextResponse.json({
    success: true,
    scanned: stale.length,
    purged,
    archivedFallback: skipped,
    cutoff: cutoff.toISOString(),
  })
}
