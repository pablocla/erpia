/** Cookie legible por middleware para rutas SSR (/claver-cloud). */
export const AUTH_TOKEN_COOKIE = "claver_token"
export const AUTH_TOKEN_COOKIE_MAX_AGE = 60 * 60 * 24 * 7

export function buildAuthCookieOptions(
  isProd = process.env.NODE_ENV === "production",
) {
  return {
    path: "/",
    maxAge: AUTH_TOKEN_COOKIE_MAX_AGE,
    sameSite: "lax" as const,
    secure: isProd,
    httpOnly: false,
  }
}

function cookieSecureFlag(): string {
  return typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : ""
}

export function setAuthTokenCookie(token: string) {
  if (typeof document === "undefined") return
  document.cookie = `${AUTH_TOKEN_COOKIE}=${encodeURIComponent(token)}; path=/; max-age=${AUTH_TOKEN_COOKIE_MAX_AGE}; SameSite=Lax${cookieSecureFlag()}`
}

export function clearAuthTokenCookie() {
  if (typeof document === "undefined") return
  document.cookie = `${AUTH_TOKEN_COOKIE}=; path=/; max-age=0; SameSite=Lax${cookieSecureFlag()}`
}