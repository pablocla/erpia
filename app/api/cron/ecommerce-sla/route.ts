import { type NextRequest, NextResponse } from "next/server"
import { checkEcommerceStockSLA } from "@/lib/ecommerce/stock-alerts-sla"
import { requireCronAuth } from "@/lib/auth/cron-guard"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) return denied

  try {
    const result = await checkEcommerceStockSLA()
    return NextResponse.json(result)
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
