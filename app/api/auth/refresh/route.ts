/**
 * POST /api/auth/refresh — Refresh an expired JWT
 * Accepts expired token, verifies user still exists & active, issues new token.
 * Uses jose (Edge-compatible) — consistent with the rest of the auth system.
 */
import { type NextRequest, NextResponse } from "next/server"
import { decodeJwt, SignJWT, jwtVerify } from "jose"
import { prisma } from "@/lib/prisma"
import { checkRateLimit } from "@/lib/auth/rate-limiter"
import { getEncodedJwtSecret } from "@/lib/auth/jwt-secret"
import { AUTH_TOKEN_COOKIE, buildAuthCookieOptions } from "@/lib/auth/token-cookie"

export async function POST(request: NextRequest) {
  // Rate limit refresh attempts
  const rlResponse = checkRateLimit(request, "refresh", 10, 5 * 60 * 1000)
  if (rlResponse) return rlResponse

  try {
    const jwtSecret = getEncodedJwtSecret()
    const authHeader = request.headers.get("authorization")
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Token requerido" }, { status: 401 })
    }

    const token = authHeader.substring(7)

    // Verify signature first, allow if it's just expired
    let decoded: any
    try {
      const result = await jwtVerify(token, jwtSecret)
      decoded = result.payload
    } catch (error: any) {
      if (error?.code === "ERR_JWT_EXPIRED") {
        decoded = decodeJwt(token)
      } else {
        return NextResponse.json({ error: "Token inválido" }, { status: 401 })
      }
    }

    if (!decoded?.userId) {
      return NextResponse.json({ error: "Token inválido" }, { status: 401 })
    }

    // Reject tokens older than 30 days (absolute expiry)
    const MAX_TOKEN_AGE_SECONDS = 30 * 24 * 60 * 60
    if (decoded.iat && Date.now() / 1000 - decoded.iat > MAX_TOKEN_AGE_SECONDS) {
      return NextResponse.json(
        { error: "Token demasiado antiguo. Inicie sesión nuevamente.", code: "TOKEN_TOO_OLD" },
        { status: 401 },
      )
    }

    // Verify user still exists and is active
    const usuario = await prisma.usuario.findUnique({
      where: { id: decoded.userId },
      select: { id: true, nombre: true, email: true, rol: true, empresaId: true, activo: true },
    })

    if (!usuario || !usuario.activo) {
      return NextResponse.json(
        { error: "Usuario inactivo o no encontrado" },
        { status: 401 },
      )
    }

    // Issue fresh token using jose
    const newToken = await new SignJWT({
      userId: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
      empresaId: usuario.empresaId,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("24h")
      .sign(jwtSecret)

    const res = NextResponse.json({
      token: newToken,
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
        empresaId: usuario.empresaId,
      },
    })
    res.cookies.set(AUTH_TOKEN_COOKIE, newToken, buildAuthCookieOptions())
    return res
  } catch (error) {
    console.error("Error en refresh:", error)
    return NextResponse.json({ error: "Error al renovar sesión" }, { status: 500 })
  }
}
