import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { withAuthAndTenant } from "@/lib/auth/empresa-guard"
import { requirePermiso } from "@/lib/auth/permisos-guard"
import { z } from "zod"
import { ipDe, registrarAuditoriaPos } from "@/lib/pos/descuento-supervisor"

const movimientoSchema = z.object({
  cajaId: z.number().int().positive(),
  tipo: z.enum(["ingreso", "egreso"]),
  concepto: z.string().min(1),
  monto: z.number().positive(),
  medioPago: z.enum(["efectivo", "tarjeta_debito", "tarjeta_credito", "transferencia", "cheque"]).default("efectivo"),
  referencia: z.string().optional(),
})

export const GET = withAuthAndTenant(async (request: NextRequest, auth) => {
  try {

    const { searchParams } = new URL(request.url)
    const cajaId = searchParams.get("cajaId")

    if (!cajaId) return NextResponse.json({ error: "cajaId requerido" }, { status: 400 })

    const cajaIdParsed = Number(cajaId)
    if (Number.isNaN(cajaIdParsed) || cajaIdParsed <= 0) {
      return NextResponse.json({ error: "cajaId inválido" }, { status: 400 })
    }

    const caja = await prisma.caja.findUnique({
      where: { id: cajaIdParsed },
      select: { id: true, empresaId: true },
    })

    if (!caja) return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 })
    if (caja.empresaId !== auth.empresaId) {
      return NextResponse.json({ error: "Acceso denegado" }, { status: 403 })
    }

    const movimientos = await prisma.movimientoCaja.findMany({
      where: { cajaId: caja.id },
      orderBy: { createdAt: "desc" },
    })

    return NextResponse.json(movimientos)
  } catch (error) {
    console.error("Error al obtener movimientos:", error)
    return NextResponse.json({ error: "Error al obtener movimientos" }, { status: 500 })
  }
})

export const POST = withAuthAndTenant(async (request: NextRequest, auth) => {
  try {
    const deniedCaja = requirePermiso(auth, "caja", "cerrar_caja")
    if (deniedCaja) return deniedCaja

    const body = await request.json()
    const validacion = movimientoSchema.safeParse(body)
    if (!validacion.success) {
      return NextResponse.json({ error: "Datos inválidos", detalles: validacion.error.errors }, { status: 400 })
    }
    const { cajaId, tipo, concepto, monto, medioPago, referencia } = validacion.data

    if (tipo === "egreso") {
      const deniedEgreso = requirePermiso(auth, "ventas", "anular")
      if (deniedEgreso) return deniedEgreso
    }

    const caja = await prisma.caja.findUnique({
      where: { id: cajaId },
      select: { id: true, estado: true, empresaId: true },
    })
    if (!caja) return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 })
    if (caja.empresaId !== auth.empresaId) {
      return NextResponse.json({ error: "Acceso denegado" }, { status: 403 })
    }
    if (caja.estado === "cerrada") {
      return NextResponse.json({ error: "No se pueden agregar movimientos a una caja cerrada" }, { status: 400 })
    }

    const movimiento = await prisma.movimientoCaja.create({
      data: { cajaId, tipo, concepto, monto, medioPago, referencia },
    })

    await registrarAuditoriaPos({
      accion: `movimiento_caja_${tipo}`,
      modulo: "caja",
      entidad: "MovimientoCaja",
      entidadId: movimiento.id,
      auth,
      monto,
      motivo: concepto,
      ip: ipDe(request),
      extra: { cajaId, medioPago },
    })

    return NextResponse.json(movimiento, { status: 201 })
  } catch (error) {
    console.error("Error al registrar movimiento:", error)
    return NextResponse.json({ error: "Error al registrar movimiento" }, { status: 500 })
  }
})
