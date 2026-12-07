import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  CONCESIONARIA_SKU,
  normalizeFichaMeta,
  type FichaVehiculoMeta,
} from "@/lib/concesionaria/concesionaria-service"

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ empresaId: string }> },
) {
  const empresaId = Number((await params).empresaId)
  if (!empresaId) return NextResponse.json({ error: "Agencia inválida" }, { status: 400 })

  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { id: true, nombre: true, telefono: true, direccion: true },
  })
  if (!empresa) return NextResponse.json({ error: "Agencia no encontrada" }, { status: 404 })

  const [vehiculosRaw, fichasRaw] = await Promise.all([
    prisma.vehiculoConcesionaria.findMany({
      where: { empresaId, activo: true, estado: "salon" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        marca: true,
        modelo: true,
        anio: true,
        kilometros: true,
        precioVenta: true,
        consignacion: true,
        observaciones: true,
      },
    }),
    prisma.nicheMovimiento.findMany({
      where: { empresaId, appSku: CONCESIONARIA_SKU, categoria: "ficha_vehiculo" },
      select: { metadata: true },
    }),
  ])

  const fichaMap = new Map<number, FichaVehiculoMeta>()
  for (const row of fichasRaw) {
    const meta = row.metadata as Partial<FichaVehiculoMeta> | null
    const vid = Number(meta?.vehiculoId || 0)
    if (vid > 0 && !fichaMap.has(vid)) {
      fichaMap.set(vid, normalizeFichaMeta(vid, meta))
    }
  }

  // Nunca exponer precioToma, gastos, consignante ni comisiones en ruta pública
  const vehiculos = vehiculosRaw.map((v) => {
    const f = fichaMap.get(v.id)
    return {
      id: v.id,
      marca: v.marca,
      modelo: v.modelo,
      version: f?.version ?? null,
      anio: v.anio,
      kilometros: v.kilometros,
      color: f?.color ?? null,
      combustible: f?.combustible ?? "Nafta",
      transmision: f?.transmision ?? "Manual",
      puertas: f?.puertas ?? 5,
      moneda: f?.moneda ?? "ARS",
      precioVenta:
        f?.moneda === "USD"
          ? Number(f.precioVentaUsd ?? v.precioVenta)
          : Number(v.precioVenta),
      fotos: f?.fotos ?? [],
      observaciones: v.observaciones,
    }
  })

  return NextResponse.json({ empresa, vehiculos })
}
