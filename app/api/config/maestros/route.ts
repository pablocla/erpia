/**
 * /api/config/maestros — CRUD genérico para todos los maestros empresa-scoped
 *
 * GET  ?modelo=tipoAsiento&empresaId=1        → lista maestros activos
 * POST { modelo, ...data }                     → crea un nuevo registro
 * PUT  { modelo, id, ...data }                 → actualiza
 * DELETE { modelo, id }                         → soft-delete (activo=false)
 *
 * Modelos soportados: rubroContable, tipoAsiento, tipoComprobanteMaestro,
 * tipoRetencion, regimenRetencion, tipoMovimientoBancario, conceptoCobroPago,
 * entidadFinanciera, sucursal, cobrador, tipoOperacionComercial, cajaTipo
 */

import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { maestroService } from "@/lib/config/maestro-service"

const MODELOS_VALIDOS = [
  "rubroContable", "tipoAsiento", "tipoComprobanteMaestro",
  "tipoRetencion", "regimenRetencion", "tipoMovimientoBancario",
  "conceptoCobroPago", "entidadFinanciera", "sucursal", "cobrador",
  "tipoOperacionComercial", "cajaTipo",
] as const

type MaestroModel = (typeof MODELOS_VALIDOS)[number]

function validarModelo(modelo: string | null): modelo is MaestroModel {
  return modelo != null && MODELOS_VALIDOS.includes(modelo as MaestroModel)
}

export async function GET(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const { searchParams } = new URL(request.url)
    const modelo = searchParams.get("modelo")

    if (!validarModelo(modelo)) {
      return NextResponse.json({ error: "Modelo inválido", modelosValidos: MODELOS_VALIDOS }, { status: 400 })
    }

    const data = await maestroService.listar(modelo, auth.auth.empresaId)
    return NextResponse.json({ data, modelo, total: data.length })
  } catch (error) {
    console.error("Error al listar maestro:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const { modelo, empresaId: _ignoredEmpresaId, ...data } = body

    if (!validarModelo(modelo)) {
      return NextResponse.json({ error: "Modelo inválido", modelosValidos: MODELOS_VALIDOS }, { status: 400 })
    }

    const registro = await maestroService.crear(modelo, data, auth.auth.empresaId)
    return NextResponse.json({ registro }, { status: 201 })
  } catch (error) {
    console.error("Error al crear maestro:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const { modelo, id, empresaId: _ignoredEmpresaId, ...data } = body

    if (!validarModelo(modelo) || !id) {
      return NextResponse.json({ error: "modelo e id requeridos" }, { status: 400 })
    }

    const existing = await maestroService.obtener(modelo, Number(id))
    if (!existing || existing.empresaId !== auth.auth.empresaId) {
      return NextResponse.json({ error: "No encontrado" }, { status: 404 })
    }

    const registro = await maestroService.actualizar(modelo, Number(id), data)
    return NextResponse.json({ registro })
  } catch (error) {
    console.error("Error al actualizar maestro:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const { modelo, id } = body

    if (!validarModelo(modelo) || !id) {
      return NextResponse.json({ error: "modelo e id requeridos" }, { status: 400 })
    }

    const existing = await maestroService.obtener(modelo, Number(id))
    if (!existing || existing.empresaId !== auth.auth.empresaId) {
      return NextResponse.json({ error: "No encontrado" }, { status: 404 })
    }

    await maestroService.desactivar(modelo, Number(id))
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("Error al eliminar maestro:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
