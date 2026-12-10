/**
 * /api/config/asientos — CRUD mapeo de cuentas contables para asientos automáticos
 *
 * GET  ?empresaId=1                        → lista todos
 * GET  ?empresaId=1&tipoTransaccion=venta  → filtrar
 * PUT  { id, cuentaCodigo, cuentaNombre? } → actualizar mapeo
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { invalidateConfigCache } from "@/lib/config/parametro-service"
import { getAuthContext } from "@/lib/auth/empresa-guard"

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response

    const { searchParams } = new URL(request.url)
    const requested = searchParams.get("empresaId")
    if (requested && Number(requested) !== auth.auth.empresaId) {
      return NextResponse.json({ error: "No encontrado" }, { status: 404 })
    }
    const empresaId = auth.auth.empresaId
    const tipoTransaccion = searchParams.get("tipoTransaccion")

    const config = await prisma.configAsientoCuenta.findMany({
      where: {
        empresaId,
        activo: true,
        ...(tipoTransaccion ? { tipoTransaccion } : {}),
      },
      orderBy: [{ tipoTransaccion: "asc" }, { campo: "asc" }],
    })

    return NextResponse.json({ config })
  } catch (error) {
    console.error("Error al obtener config asientos:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response

    const body = await request.json()
    const { id, cuentaCodigo, cuentaNombre } = body

    if (!id || !cuentaCodigo) {
      return NextResponse.json({ error: "id y cuentaCodigo requeridos" }, { status: 400 })
    }

    const propio = await prisma.configAsientoCuenta.findFirst({
      where: { id: Number(id), empresaId: auth.auth.empresaId },
      select: { id: true },
    })
    if (!propio) return NextResponse.json({ error: "No encontrado" }, { status: 404 })

    const config = await prisma.configAsientoCuenta.update({
      where: { id: propio.id },
      data: {
        cuentaCodigo,
        ...(cuentaNombre !== undefined ? { cuentaNombre } : {}),
      },
    })

    invalidateConfigCache()
    return NextResponse.json({ config })
  } catch (error) {
    console.error("Error al actualizar config asientos:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
