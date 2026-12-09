import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { requirePermiso } from "@/lib/auth/permisos-guard"
import { prisma } from "@/lib/prisma"
import { ROLES_SISTEMA, type RolSistema } from "@/lib/auth/roles"
import {
  CLAVE_TOPE_PREFIX,
  ipDe,
  registrarAuditoriaPos,
  resolverTopeDescuento,
} from "@/lib/pos/descuento-supervisor"

const CODIGOS_CONFIGURABLES = ROLES_SISTEMA.map((r) => r.codigo).filter((c) => c !== "dueno") as [RolSistema, ...RolSistema[]]

const schema = z.object({
  rol: z.enum(CODIGOS_CONFIGURABLES),
  descuentoMaxPct: z.number().min(0).max(100),
})

/** GET → tope efectivo de descuento por rol para la empresa (override de empresa o default del rol). */
export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response
  const topes = await Promise.all(
    ROLES_SISTEMA.map(async (r) => {
      const t = await resolverTopeDescuento(ctx.auth.empresaId, r.codigo)
      return { rol: r.codigo, descuentoMaxPct: t.maxPct, fuente: t.fuente }
    }),
  )
  return NextResponse.json({ topes })
}

/** PUT { rol, descuentoMaxPct } → fija el tope de la empresa para un rol (solo quien puede editar configuración). */
export async function PUT(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response
    const denied = requirePermiso(ctx.auth, "configuracion", "editar")
    if (denied) return denied

    const parsed = schema.safeParse(await request.json().catch(() => ({})))
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos", detalles: parsed.error.flatten() }, { status: 400 })
    }
    const { rol, descuentoMaxPct } = parsed.data
    const clave = `${CLAVE_TOPE_PREFIX}${rol}`
    const existente = await prisma.parametroFiscal.findFirst({ where: whereEmpresa(ctx.auth.empresaId, { clave }) })
    if (existente) {
      await prisma.parametroFiscal.update({ where: { id: existente.id }, data: { valor: descuentoMaxPct, activo: true } })
    } else {
      await prisma.parametroFiscal.create({
        data: {
          empresaId: ctx.auth.empresaId,
          clave,
          valor: descuentoMaxPct,
          descripcion: `Tope de descuento POS para el rol ${rol}`,
          categoria: "operativo",
          activo: true,
        },
      })
    }
    await registrarAuditoriaPos({
      accion: "descuento_tope_config",
      modulo: "pos",
      entidad: "ParametroFiscal",
      auth: ctx.auth,
      descuentoPct: descuentoMaxPct,
      ip: ipDe(request),
      extra: { rolConfigurado: rol, valorAnterior: existente ? Number(existente.valor) : null },
    })
    return NextResponse.json({ ok: true, rol, descuentoMaxPct })
  } catch (error) {
    console.error("[PUT /api/pos/descuento-config]", error)
    return NextResponse.json({ error: "No se pudo guardar el tope" }, { status: 500 })
  }
}
