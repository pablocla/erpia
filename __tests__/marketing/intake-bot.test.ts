import { afterEach, describe, expect, it } from "vitest"
import {
  isPublicIntakeBotPath,
  resolveIntakeBotReply,
} from "@/lib/marketing/intake-bot-engine"
import { getClaverAnalystEmails } from "@/lib/auth/claver-analyst"
import { emailService } from "@/lib/email/email-service"

describe("Public Intake Bot & Canalización Comercial", () => {
  const originalResend = process.env.RESEND_API_KEY
  const originalSmtpHost = process.env.SMTP_HOST
  const originalSmtpUser = process.env.SMTP_USER
  const originalSmtpPass = process.env.SMTP_PASS

  afterEach(() => {
    process.env.RESEND_API_KEY = originalResend
    process.env.SMTP_HOST = originalSmtpHost
    process.env.SMTP_USER = originalSmtpUser
    process.env.SMTP_PASS = originalSmtpPass
  })

  it("solo se muestra en rutas comerciales públicas de Claver", () => {
    for (const allowed of ["/", "/software", "/demo", "/demo/concesionaria", "/f", "/claver/contacto"]) {
      expect(isPublicIntakeBotPath(allowed)).toBe(true)
    }

    for (const blocked of [
      "/dashboard",
      "/dashboard/pos",
      "/menu/bar-demo",
      "/agencia/1",
      "/login",
      "/claver-cloud",
      "/holding",
      "/claver/agent-city/app",
    ]) {
      expect(isPublicIntakeBotPath(blocked)).toBe(false)
    }
  })

  it("responde con links directos para concesionarias, precios, ARCA y derivación", () => {
    const autos = resolveIntakeBotReply("tengo una concesionaria de autos usados")
    expect(autos.suggestedTipo).toBe("demo")
    expect(autos.links?.some((l) => l.href === "/demo/concesionaria")).toBe(true)

    const precios = resolveIntakeBotReply("cuanto cuesta el plan mensual con mercado pago")
    expect(precios.reply).toContain("29.900")
    expect(precios.links?.some((l) => l.href.includes("/dashboard/mi-plan"))).toBe(true)

    const arca = resolveIntakeBotReply("como activo factura electronica arca con mi contador")
    expect(arca.suggestedTipo).toBe("reunion")
    expect(arca.reply.toLowerCase()).toContain("csr")

    const asesor = resolveIntakeBotReply("quiero hablar con un asesor por mi negocio")
    expect(asesor.openCaptureForm).toBe(true)
  })

  it("getClaverAnalystEmails siempre incluye pabloclavero03@gmail.com", () => {
    const emails = getClaverAnalystEmails()
    expect(emails).toContain("pabloclavero03@gmail.com")
  })

  it("emailService.isConfigured() detecta RESEND_API_KEY incluso sin SMTP", () => {
    delete process.env.SMTP_HOST
    delete process.env.SMTP_USER
    delete process.env.SMTP_PASS
    process.env.RESEND_API_KEY = "re_test_123456"

    expect(emailService.isConfigured()).toBe(true)
  })
})
