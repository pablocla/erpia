import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { MeliAutosError, sincronizarSalonEnMeli } from "@/lib/concesionaria/meli-autos-service"

export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = (await request.json().catch(() => ({}))) as { listingType?: string }
    const res = await sincronizarSalonEnMeli(auth.auth.empresaId, body.listingType)
    return NextResponse.json({ ok: true, ...res })
  } catch (error) {
    if (error instanceof MeliAutosError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          ...(error.code === "MERCADO_LIBRE_NO_CONFIGURADO"
            ? { connectUrl: "/dashboard/integraciones" }
            : {}),
        },
        { status: error.status },
      )
    }
    console.error("[POST /api/concesionaria/meli/sync-salon]", error)
    return NextResponse.json({ error: "Error al sincronizar salón con Mercado Libre" }, { status: 500 })
  }
}
