import { type NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  CONCESIONARIA_SKU,
  normalizeFichaMeta,
  type FichaVehiculoMeta,
} from "@/lib/concesionaria/concesionaria-service"

const DEMO_AGENCIA_CUIT = "DEMO-AGENCIA-0001"

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ empresaId: string }> },
) {
  const rawParam = (await params).empresaId.trim()
  let empresa: { id: number; nombre: string; telefono: string | null; direccion: string | null } | null = null

  if (rawParam.toLowerCase() === "demo") {
    empresa = await prisma.empresa.findUnique({
      where: { cuit: DEMO_AGENCIA_CUIT },
      select: { id: true, nombre: true, telefono: true, direccion: true },
    })

    if (!empresa) {
      empresa = await prisma.empresa.create({
        data: {
          nombre: "Claver Motors Demo",
          razonSocial: "Claver Motors Demo SRL",
          cuit: DEMO_AGENCIA_CUIT,
          direccion: "Av. Pellegrini 1420, Rosario",
          telefono: "+54 9 341 555-0100",
          email: "agencia-demo@claver.com.ar",
          puntoVenta: 1,
          entorno: "homologacion",
          rubro: "concesionaria",
          modoLite: "completo",
        },
        select: { id: true, nombre: true, telefono: true, direccion: true },
      })
    }

    const totalVehiculos = await prisma.vehiculoConcesionaria.count({
      where: { empresaId: empresa.id, activo: true },
    })
    if (totalVehiculos === 0) {
      try {
        const { provisionIndustryDemo } = await import("@/lib/comercial/industry-demo-service")
        await provisionIndustryDemo(empresa.id, "concesionaria")
        empresa = await prisma.empresa.findUnique({
          where: { id: empresa.id },
          select: { id: true, nombre: true, telefono: true, direccion: true },
        })
      } catch (err) {
        console.warn("[GET /api/public/agencia/demo] auto-provision falló:", err)
      }
    }
  } else {
    const numericId = Number(rawParam)
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: "Agencia inválida" }, { status: 400 })
    }
    empresa = await prisma.empresa.findUnique({
      where: { id: numericId },
      select: { id: true, nombre: true, telefono: true, direccion: true },
    })
  }

  if (!empresa) return NextResponse.json({ error: "Agencia no encontrada" }, { status: 404 })
  const empresaId = empresa.id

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
