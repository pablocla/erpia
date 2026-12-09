import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { normalizarRolSistema } from "@/lib/auth/permisos-guard"
import {
  PIN_REGEX,
  ROLES_SUPERVISOR,
  guardarPinSupervisor,
  ipDe,
  pinEsDebil,
  registrarAuditoriaPos,
  tienePinSupervisor,
} from "@/lib/pos/descuento-supervisor"

const schema = z.object({ pin: z.string().regex(PIN_REGEX, "El PIN debe tener entre 4 y 6 dígitos") })

function esSupervisor(rol: string) {
  const r = normalizarRolSistema(rol)
  return Boolean(r && ROLES_SUPERVISOR.includes(r))
}

/** GET → { configurado } del usuario logueado. Nunca devuelve el PIN ni su hash. */
export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response
  if (!esSupervisor(ctx.auth.rol)) {
    return NextResponse.json({ error: "Solo dueño o gerente tienen PIN de supervisor", codigo: "PERMISO_DENEGADO" }, { status: 403 })
  }
  return NextResponse.json({ configurado: await tienePinSupervisor(ctx.auth.empresaId, ctx.auth.userId) })
}

/** PUT { pin } → define/cambia el PIN de supervisor propio (se guarda hasheado con bcrypt). */
export async function PUT(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response
    if (!esSupervisor(ctx.auth.rol)) {
      return NextResponse.json({ error: "Solo dueño o gerente pueden definir un PIN de supervisor", codigo: "PERMISO_DENEGADO" }, { status: 403 })
    }

    const parsed = schema.safeParse(await request.json().catch(() => ({})))
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "PIN inválido" }, { status: 400 })
    }
    if (pinEsDebil(parsed.data.pin)) {
      return NextResponse.json(
        { error: "PIN demasiado fácil (repetido o consecutivo). Elegí otro.", codigo: "PIN_DEBIL" },
        { status: 400 },
      )
    }

    await guardarPinSupervisor(ctx.auth.empresaId, ctx.auth.userId, parsed.data.pin)
    await registrarAuditoriaPos({
      accion: "pin_supervisor_definido",
      modulo: "pos",
      entidad: "Usuario",
      entidadId: ctx.auth.userId,
      auth: ctx.auth,
      ip: ipDe(request),
    })
    return NextResponse.json({ ok: true, configurado: true })
  } catch (error) {
    console.error("[PUT /api/pos/supervisor-pin]", error)
    return NextResponse.json({ error: "No se pudo guardar el PIN" }, { status: 500 })
  }
}
