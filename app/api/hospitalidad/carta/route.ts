import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { estacionDeCategoria } from "@/lib/hospitalidad/estaciones"

/**
 * GET /api/hospitalidad/carta — carta real de la empresa (productos esPlato activos)
 * con su categoría y la estación derivada (barra/cocina/...). La usa /mozo.
 */
export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  const productos = await prisma.producto.findMany({
    where: whereEmpresa(ctx.auth.empresaId, { esPlato: true, activo: true, deletedAt: null }),
    select: {
      id: true,
      nombre: true,
      precioVenta: true,
      categoria: { select: { id: true, nombre: true, orden: true, parent: { select: { nombre: true } } } },
    },
    orderBy: [{ categoria: { orden: "asc" } }, { nombre: "asc" }],
  })

  return NextResponse.json({
    success: true,
    productos: productos.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      precio: Number(p.precioVenta),
      categoriaId: p.categoria?.id ?? null,
      categoriaNombre: p.categoria?.nombre ?? "Otros",
      estacion: estacionDeCategoria(p.categoria),
    })),
  })
}
