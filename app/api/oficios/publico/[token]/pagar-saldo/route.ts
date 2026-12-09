import { NextRequest, NextResponse } from "next/server"
import { getTrabajoByTokenPublico } from "@/lib/oficios/oficios-service"
import { crearPreferenciaPago, obtenerConfigMP } from "@/lib/mercadopago/mercadopago-service"
import { getPublicAppUrl } from "@/lib/config/public-app-url"
import { prisma } from "@/lib/prisma"

export async function POST(
  _request: NextRequest,
  props: { params: Promise<{ token: string }> },
) {
  const params = await props.params
  try {
    const trabajo = await getTrabajoByTokenPublico(params.token)
    if (!trabajo) {
      return NextResponse.json({ ok: false, error: "Trabajo no encontrado" }, { status: 404 })
    }

    if (trabajo.saldoPagado) {
      return NextResponse.json({ ok: false, error: "El saldo final ya fue cobrado" }, { status: 409 })
    }

    const montoAcordado = Number(trabajo.montoAcordado || 0)
    if (montoAcordado <= 0) {
      return NextResponse.json({ ok: false, error: "El trabajo no tiene un monto acordado" }, { status: 400 })
    }

    const montoSena = trabajo.senaPagada
      ? Math.round((montoAcordado * (trabajo.porcentajeSena || 30)) / 100)
      : 0
    const montoSaldo = Math.max(0, Math.round(montoAcordado - montoSena))
    if (montoSaldo <= 0) {
      return NextResponse.json({ ok: false, error: "No hay saldo pendiente para cobrar" }, { status: 400 })
    }

    const config = await obtenerConfigMP(trabajo.empresaId)
    if (!config?.activo || !config.accessToken) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Mercado Pago no está configurado para esta empresa. No se puede cobrar el saldo online.",
        },
        { status: 503 },
      )
    }

    const baseUrl = getPublicAppUrl()
    try {
      const pref = await crearPreferenciaPago({
        empresaId: trabajo.empresaId,
        titulo: `Saldo trabajo - ${trabajo.titulo.slice(0, 40)}`,
        monto: montoSaldo,
        takeRatePercentage: 2.5,
        externalReference: `OFICIO_SALDO_${trabajo.id}`,
        backUrls: {
          success: `${baseUrl}/p/trabajo/${trabajo.tokenPublico}?pago_saldo=exitoso`,
          failure: `${baseUrl}/p/trabajo/${trabajo.tokenPublico}?pago_saldo=fallido`,
          pending: `${baseUrl}/p/trabajo/${trabajo.tokenPublico}?pago_saldo=pendiente`,
        },
      })

      const preferenceId = pref.id ?? pref.preference_id ?? null
      if (preferenceId) {
        await prisma.oficioTrabajo.update({
          where: { id: trabajo.id },
          data: { mpPreferenceIdSaldo: String(preferenceId) },
        })
      }

      return NextResponse.json({
        ok: true,
        data: {
          initPoint: pref.initPoint,
          montoSaldo,
          preferenceId,
        },
      })
    } catch (mpError: any) {
      return NextResponse.json(
        {
          ok: false,
          error: mpError?.message ?? "No se pudo crear la preferencia de Mercado Pago",
        },
        { status: 502 },
      )
    }
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
}
