import { type NextRequest, NextResponse } from "next/server"
import { manejarUpdateTelegram } from "@/lib/telegram/telegram-commands"
import { validarSecretoCompartido } from "@/lib/auth/webhook-guard"

/**
 * POST /api/webhooks/telegram — Webhook del Bot de Telegram
 * Configurar en BotFather o con setWebhook apuntando a esta URL.
 */
export async function POST(request: NextRequest) {
  if (
    !validarSecretoCompartido(request, process.env.TELEGRAM_WEBHOOK_SECRET, [
      "x-telegram-bot-api-secret-token",
    ])
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const update = await request.json()
    await manejarUpdateTelegram(update)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("[Telegram Webhook] Error:", error)
    return NextResponse.json({ ok: true })
  }
}