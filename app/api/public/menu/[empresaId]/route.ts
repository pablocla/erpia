/**
 * GET /api/public/menu/{empresaId}?mesa=N[&salon=ID] — carta pública (QR).
 *
 * Bajo /api/public/ porque es la única rama pública del middleware
 * (/api/menu-publico requiere Bearer en prod). Valida empresa y mesa contra DB.
 * Rate-limit por IP (checkRateLimit existente).
 */
import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkRateLimit } from "@/lib/auth/rate-limiter"
import { resolverMesaPublica } from "@/lib/hospitalidad/comanda-mesa-service"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ empresaId: string }> },
) {
  const blocked = checkRateLimit(request, "public-menu-get", 120, 15 * 60 * 1000)
  if (blocked) return blocked

  const { empresaId: raw } = await params
  const empresaId = Number(raw)
  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    return NextResponse.json({ success: false, error: "Empresa inválida" }, { status: 400 })
  }

  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { id: true, nombre: true },
  })
  if (!empresa) {
    return NextResponse.json({ success: false, error: "Comercio no encontrado" }, { status: 404 })
  }

  const sp = request.nextUrl.searchParams
  let mesa: { id: number; numero: number; salonNombre: string } | null = null
  if (sp.get("mesa")) {
    const salonRaw = sp.get("salon")
    const r = await resolverMesaPublica(empresaId, Number(sp.get("mesa")), salonRaw ? Number(salonRaw) : undefined)
    if (!r.ok) return NextResponse.json({ success: false, error: r.error }, { status: r.status })
    mesa = { id: r.data.id, numero: r.data.numero, salonNombre: r.data.salonNombre }
  }

  const productos = await prisma.producto.findMany({
    where: { empresaId, esPlato: true, activo: true, deletedAt: null },
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      precioVenta: true,
      categoria: { select: { id: true, nombre: true, orden: true } },
    },
    orderBy: [{ categoria: { orden: "asc" } }, { nombre: "asc" }],
  })

  return NextResponse.json({
    success: true,
    empresa: { id: empresa.id, nombre: empresa.nombre, logoUrl: null },
    mesa,
    platos: productos.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      descripcion: p.descripcion,
      precioVenta: Number(p.precioVenta),
      categoriaId: p.categoria?.id ?? null,
      categoriaNombre: p.categoria?.nombre ?? null,
      categoriaOrden: p.categoria?.orden ?? 999,
    })),
  })
}
