import { describe, it, expect, vi, afterEach } from "vitest"
import { NextRequest } from "next/server"
import { SignJWT } from "jose"
import { AUTH_TOKEN_COOKIE, AUTH_TOKEN_COOKIE_MAX_AGE, buildAuthCookieOptions } from "@/lib/auth/token-cookie"
import { getEncodedJwtSecret } from "@/lib/auth/jwt-secret"

const mockAuthenticateWithGoogle = vi.fn()

vi.mock("@/lib/auth/google-auth-service", () => ({
  authenticateWithGoogle: (...args: unknown[]) => mockAuthenticateWithGoogle(...args),
}))

vi.mock("@/lib/auth/rate-limiter", () => ({
  checkRateLimit: () => null,
}))

describe("login -> claver-cloud session flow", () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    delete process.env.JWT_SECRET
  })

  it("buildAuthCookieOptions devuelve opciones consistentes para prod y dev", () => {
    expect(AUTH_TOKEN_COOKIE).toBe("claver_token")
    expect(buildAuthCookieOptions(false)).toEqual({
      path: "/",
      maxAge: AUTH_TOKEN_COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: false,
      httpOnly: false,
    })
    expect(buildAuthCookieOptions(true)).toEqual({
      path: "/",
      maxAge: AUTH_TOKEN_COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: true,
      httpOnly: false,
    })
  })

  it("POST /api/auth/google setea cookie claver_token en la respuesta HTTP", async () => {
    mockAuthenticateWithGoogle.mockResolvedValueOnce({
      success: true,
      token: "jwt-google-test-token",
      isNewUser: false,
      usuario: {
        id: 1,
        nombre: "Pablo Clavero",
        email: "pabloclavero03@gmail.com",
        rol: "dueno",
        empresaId: 1,
      },
    })

    const { POST } = await import("@/app/api/auth/google/route")
    const req = new NextRequest("https://claver.com.ar/api/auth/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken: "fake-google-id-token" }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const setCookie = res.headers.get("set-cookie") ?? ""
    expect(setCookie).toContain(`${AUTH_TOKEN_COOKIE}=jwt-google-test-token`)
    expect(setCookie).toContain("Path=/")
  })

  it("middleware valida JWT en /claver-cloud aunque JWT_SECRET tenga espacios/salto de línea", async () => {
    process.env.JWT_SECRET = "  my-secret-value-with-trailing-newline\n"
    const jwt = await new SignJWT({
      userId: 1,
      email: "pabloclavero03@gmail.com",
      rol: "dueno",
      empresaId: 1,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(getEncodedJwtSecret())

    const { middleware } = await import("@/middleware")
    const req = new NextRequest("https://claver.com.ar/claver-cloud", {
      headers: {
        cookie: `${AUTH_TOKEN_COOKIE}=${encodeURIComponent(jwt)}`,
      },
    })

    const res = await middleware(req)
    expect(res.status).toBe(200)
    expect(res.headers.get("location")).toBeNull()
  })

  it("middleware redirige cookie inválida en /claver-cloud a /login?next=/claver-cloud&session_expired=1 y borra cookie", async () => {
    process.env.JWT_SECRET = "secret-para-test-claver-cloud"
    const { middleware } = await import("@/middleware")
    const req = new NextRequest("https://claver.com.ar/claver-cloud", {
      headers: {
        cookie: `${AUTH_TOKEN_COOKIE}=token-invalido-roto`,
      },
    })

    const res = await middleware(req)
    expect(res.status).toBe(307)
    const location = res.headers.get("location") ?? ""
    const redirectUrl = new URL(location)
    expect(redirectUrl.pathname).toBe("/login")
    expect(redirectUrl.searchParams.get("next")).toBe("/claver-cloud")
    expect(redirectUrl.searchParams.get("session_expired")).toBe("1")

    const setCookie = res.headers.get("set-cookie") ?? ""
    expect(setCookie).toContain(`${AUTH_TOKEN_COOKIE}=;`)
    expect(setCookie).toContain("Max-Age=0")
  })
})
