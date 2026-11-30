/**
 * POST /api/public/menu/{empresaId}/pedido — el comensal confirma el carrito desde el QR de su mesa.
 * Body: { mesa: number, salon?: number, nombre?: string, items: [{ productoId, cantidad, notas? }] }
 *
 * Crea una Comanda real (enviada_cocina) en esa mesa → aparece en el KDS (/api/cocina).
 * Público: valida empresa/mesa/productos contra DB y aplica rate-limit por IP y por mesa.
 * Precios: siempre de la DB.
 */
import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkRateLimit, checkRateLimitByKey } from "@/lib/auth/rate-limiter"
import {
  crearComandaMesa,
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
    const empresaId = Number(raw)
    if (!Number.isInteger(empresaId) || empresaId <= 0) {
      return NextResponse.json({ ok: false, error: "Empresa inválida" }, { status: 400 })
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return NextResponse.json({ ok: false, error: "Body inválido" }, { status: 400 })

    const lineas = validarLineasPedido(body.items)
    if (!lineas.ok) return NextResponse.json({ ok: false, error: lineas.error }, { status: lineas.status })

    const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { id: true } })
    if (!empresa) return NextResponse.json({ ok: false, error: "Comercio no encontrado" }, { status: 404 })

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
        comandaId: r.data.comanda.id,
        mesa: mesa.data.numero,
        totalItems: r.data.comanda.lineas.reduce((a, l) => a + l.cantidad, 0),
        total: r.data.total,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error("public menu pedido:", error)
    return NextResponse.json({ ok: false, error: "No se pudo enviar el pedido" }, { status: 500 })
  }
}
