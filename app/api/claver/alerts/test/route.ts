import { type NextRequest, NextResponse } from "next/server"
import { getClaverAnalystContext } from "@/lib/auth/claver-analyst"
import {
  getOwnerAlertChannelsStatus,
  notifyOwnerEvent,
} from "@/lib/ops/owner-live-alerts"

export async function GET(request: NextRequest) {
  const ctx = await getClaverAnalystContext(request)
  if (!ctx.ok) return ctx.response

  return NextResponse.json({ channels: getOwnerAlertChannelsStatus() })
}

export async function POST(request: NextRequest) {
  const ctx = await getClaverAnalystContext(request)
  if (!ctx.ok) return ctx.response

  const channels = getOwnerAlertChannelsStatus()
  const result = await notifyOwnerEvent({
    kind: "test",
    actor: ctx.auth.email,
  })

  return NextResponse.json({
    ok: result.sent,
    channels,
    result,
  })
}
