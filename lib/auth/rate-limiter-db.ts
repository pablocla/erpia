import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkRateLimit } from "@/lib/auth/rate-limiter"

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  )
}

/**
 * Rate limiter distribuido respaldado por Postgres (`logs_actividad`) para endpoints críticos
 * en Vercel serverless multi-instancia. Hace fallback silencioso a memoria si DB no responde.
 */
export async function checkRateLimitDb(
  request: NextRequest,
  namespace: string,
  maxAttempts = 15,
  windowMs = 15 * 60 * 1000,
): Promise<NextResponse | null> {
  const ip = getClientIp(request)
  const accion = `rate_limit:${namespace}`
  const since = new Date(Date.now() - windowMs)

  try {
    const attempts = await prisma.logActividad.count({
      where: {
        modulo: "rate_limit",
        accion,
        ip,
        createdAt: { gte: since },
      },
    })

    if (attempts >= maxAttempts) {
      const retryAfter = Math.ceil(windowMs / 1000)
      return NextResponse.json(
        { error: "Demasiados intentos. Intente nuevamente más tarde." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      )
    }

    await prisma.logActividad.create({
      data: {
        modulo: "rate_limit",
        accion,
        entidad: "RateLimit",
        detalle: `namespace=${namespace}`,
        ip,
      },
    })

    return null
  } catch (err) {
    console.warn("[rate-limiter-db] fallback a memoria:", err)
    return checkRateLimit(request, namespace, maxAttempts, windowMs)
  }
}
