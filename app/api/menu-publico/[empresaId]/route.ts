import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkRateLimit } from "@/lib/auth/rate-limiter"

/** Pública (middleware: solo GET /api/menu-publico/{id}). Read-only, filtrada por empresa, rate-limit por IP. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ empresaId: string }> },
) {
  const blocked = checkRateLimit(request, "menu-publico-get", 120, 15 * 60 * 1000)
  if (blocked) return blocked

  const { empresaId: empresaIdRaw } = await params
  const empresaId = Number(empresaIdRaw)

  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    return NextResponse.json({ error: "Empresa inválida" }, { status: 400 })
  }

  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { id: true, nombre: true },
  })

  if (!empresa) {
    return NextResponse.json({ error: "Carta no encontrada" }, { status: 404 })
  }

  const productos = await prisma.producto.findMany({
    where: { empresaId, esPlato: true, activo: true, deletedAt: null },
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      precioVenta: true,
      categoria: { select: { id: true, nombre: true } },
    },
    orderBy: [{ categoria: { nombre: "asc" } }, { nombre: "asc" }],
  })

  // Sin carta publicada → 404: no expone nombres de empresas por id.
  if (productos.length === 0) {
    return NextResponse.json({ error: "Carta no encontrada" }, { status: 404 })
  }

  const categorias = Array.from(
    new Map(
      productos
        .filter((p) => p.categoria)
        .map((p) => [p.categoria!.id, { id: p.categoria!.id, nombre: p.categoria!.nombre }]),
    ).values(),
  )

  const platosSinCategoria = productos.filter((p) => !p.categoria)

  return NextResponse.json({
    success: true,
    empresa,
    categorias,
    platos: productos.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      descripcion: p.descripcion,
      precioVenta: Number(p.precioVenta),
      categoriaId: p.categoria?.id ?? null,
      categoriaNombre: p.categoria?.nombre ?? null,
    })),
    platosSinCategoria: platosSinCategoria.map((p) => p.id),
  })
}