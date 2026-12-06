/**
 * /api/config/numeradores — Gestión de numeradores de documentos
 *
 * GET  ?empresaId=1            → lista todos los numeradores
 * PUT  { id, prefijo?, digitos?, activo? } → actualizar numerador
 * POST { empresaId, tipoDocumento, prefijo, digitos?, sucursal? } → crear nuevo
 */

import { NextRequest, NextResponse } from "next/server"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"

export async function GET(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const numeradores = await prisma.numerador.findMany({
      where: whereEmpresa(auth.auth.empresaId),
      orderBy: { tipoDocumento: "asc" },
    })

    return NextResponse.json({ numeradores })
  } catch (error) {
    console.error("Error al obtener numeradores:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const { tipoDocumento, prefijo, digitos, sucursal } = body

    if (!tipoDocumento || !prefijo) {
      return NextResponse.json({ error: "tipoDocumento y prefijo requeridos" }, { status: 400 })
    }

    const numerador = await prisma.numerador.create({
      data: {
        empresaId: auth.auth.empresaId,
        tipoDocumento,
        prefijo,
        digitos: digitos ?? 6,
        sucursal: sucursal ?? null,
      },
    })

    return NextResponse.json({ numerador }, { status: 201 })
  } catch (error: any) {
    if (error?.code === "P2002") {
      return NextResponse.json({ error: "Ya existe un numerador con esa combinación empresa/tipo/sucursal" }, { status: 409 })
    }
    console.error("Error al crear numerador:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const { id, prefijo, digitos, activo } = body

    if (!id) {
      return NextResponse.json({ error: "id requerido" }, { status: 400 })
    }

    const existing = await prisma.numerador.findFirst({
      where: { id: Number(id), ...whereEmpresa(auth.auth.empresaId) },
    })
    if (!existing) {
      return NextResponse.json({ error: "Numerador no encontrado" }, { status: 404 })
    }

    const numerador = await prisma.numerador.update({
      where: { id: Number(id) },
      data: {
        ...(prefijo !== undefined ? { prefijo } : {}),
        ...(digitos !== undefined ? { digitos } : {}),
        ...(activo !== undefined ? { activo } : {}),
      },
    })

    return NextResponse.json({ numerador })
  } catch (error) {
    console.error("Error al actualizar numerador:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
