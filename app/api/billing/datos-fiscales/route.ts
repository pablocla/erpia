import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import {
  DatosFiscalesError,
  getDatosFiscalesSuscriptor,
  guardarDatosFiscalesSuscriptor,
  sugerirDatosFiscalesDesdeEmpresa,
} from "@/lib/billing/datos-fiscales-suscriptor"

/** GET /api/billing/datos-fiscales — datos confirmados o sugerencia desde la empresa */
export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response
  try {
    const datos = await getDatosFiscalesSuscriptor(ctx.auth.empresaId)
    const sugerencia = datos ? null : await sugerirDatosFiscalesDesdeEmpresa(ctx.auth.empresaId)
    return NextResponse.json({ confirmados: Boolean(datos), datos, sugerencia })
  } catch (e) {
    console.error("[billing/datos-fiscales GET]", e)
    return NextResponse.json({ error: "No se pudieron cargar los datos fiscales" }, { status: 500 })
  }
}

/** PUT /api/billing/datos-fiscales — Body: { cuit, razonSocial, condicionIva } */
export async function PUT(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response
  try {
    const body = await request.json().catch(() => ({}))
    const datos = await guardarDatosFiscalesSuscriptor(ctx.auth.empresaId, body)
    return NextResponse.json({ confirmados: true, datos })
  } catch (e) {
    if (e instanceof DatosFiscalesError) {
      return NextResponse.json({ error: e.message, code: e.code, campos: e.campos }, { status: 400 })
    }
    console.error("[billing/datos-fiscales PUT]", e)
    return NextResponse.json({ error: "No se pudieron guardar los datos fiscales" }, { status: 500 })
  }
}
