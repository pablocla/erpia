/**
 * POST /api/public/menu/{empresaId}/pedido — el comensal confirma el carrito desde el QR de su mesa.
 * Body: { mesa: number, salon?: number, nombre?: string, items: [{ productoId, cantidad, notas? }] }
 *
 * Crea una Comanda real (enviada_cocina) en esa mesa → aparece en el KDS (/api/cocina).
 * Público: valida empresa/mesa/productos contra DB y aplica rate-limit por IP y por mesa.
 * Precios: siempre de la DB.
 * Opt-in: solo empresas con FeatureEmpresa `menu_qr_pedidos` activada (default apagada) → si no, 403.
 *
 * DEUDA (P1): checkRateLimit/checkRateLimitByKey son en memoria por instancia (lib/auth/rate-limiter.ts,
 * "replace with Redis"); en Vercel serverless es débil. Pendiente: rate-limit persistente y token
 * no adivinable por mesa en el QR.
 */
import { type NextRequest, NextResponse } from "next/server"
import { checkRateLimit, checkRateLimitByKey } from "@/lib/auth/rate-limiter"
import {
  crearComandaMesa,
  pedidosQrHabilitados,
  resolverEmpresaPublica,
  resolverMesaPublica,
  validarLineasPedido,
} from "@/lib/hospitalidad/comanda-mesa-service"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ empresaId: string }> },
) {
  const blocked = checkRateLimit(request, "public-menu-pedido", 10, 15 * 60 * 1000)
  if (blocked) return blocked

  try {
    const { empresaId: raw } = await params

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return NextResponse.json({ ok: false, error: "Body inválido" }, { status: 400 })

    const lineas = validarLineasPedido(body.items)
    if (!lineas.ok) return NextResponse.json({ ok: false, error: lineas.error }, { status: lineas.status })

    const empresa = await resolverEmpresaPublica(raw)
    if (!empresa) return NextResponse.json({ ok: false, error: "Carta no encontrada" }, { status: 404 })
    const empresaId = empresa.id
    if (!(await pedidosQrHabilitados(empresaId))) {
      return NextResponse.json({ ok: false, error: "Este local no recibe pedidos desde el QR" }, { status: 403 })
    }

    const mesa = await resolverMesaPublica(
      empresaId,
      Number(body.mesa),
      body.salon !== undefined && body.salon !== null ? Number(body.salon) : undefined,
    )
    if (!mesa.ok) return NextResponse.json({ ok: false, error: mesa.error }, { status: mesa.status })

    const porMesa = checkRateLimitByKey(`${empresaId}:${mesa.data.id}`, "public-menu-pedido-mesa", 20, 15 * 60 * 1000)
    if (porMesa) return porMesa

    const nombre = typeof body.nombre === "string" && body.nombre.trim() ? body.nombre.trim().slice(0, 40) : undefined

    const r = await crearComandaMesa({
      empresaId,
      mesaId: mesa.data.id,
      lineas: lineas.data,
      origen: "qr",
      mozo: nombre ? `QR · ${nombre}` : "QR mesa",
      soloPlatos: true,
    })
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })

    return NextResponse.json(
      {
        ok: true,
        comandaId: r.data.comandaId,
        agregadaAComandaAbierta: r.data.agregadaAComandaAbierta,
        mesa: r.data.mesaNumero,
        totalItems: r.data.totalItems,
        total: r.data.total,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error("public menu pedido:", error)
    return NextResponse.json({ ok: false, error: "No se pudo enviar el pedido" }, { status: 500 })
  }
}
