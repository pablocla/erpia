import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import {
  MeliAutosError,
  cambiarEstadoPublicacionMeli,
  publicarOActualizarVehiculoMeli,
} from "@/lib/concesionaria/meli-autos-service"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const vehiculoId = Number((await params).id)
  if (!vehiculoId) return NextResponse.json({ error: "ID inválido" }, { status: 400 })

  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: "publish" | "pause" | "activate" | "close"
      listingType?: string
      categoryId?: string
    }
    const action = body.action ?? "publish"

    if (action === "pause" || action === "activate" || action === "close") {
      const targetStatus = action === "pause" ? "paused" : action === "close" ? "closed" : "active"
      const res = await cambiarEstadoPublicacionMeli(auth.auth.empresaId, vehiculoId, targetStatus)
      return NextResponse.json({ ok: true, ...res })
    }

    const res = await publicarOActualizarVehiculoMeli(auth.auth.empresaId, vehiculoId, {
      listingType: body.listingType,
      categoryId: body.categoryId,
    })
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
    console.error("[POST /api/concesionaria/vehiculos/[id]/meli]", error)
    return NextResponse.json({ error: "Error al publicar en Mercado Libre" }, { status: 500 })
  }
}
