import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { isAdminRole } from "@/lib/auth/admin-roles"
import { emitirLlaveVirtual, revocarLlaveVirtual } from "@/lib/hoteleria/smart-locks-service"

export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response
  if (!isAdminRole(auth.auth.rol)) {
    return NextResponse.json({ ok: false, error: "No tenés permiso para gestionar llaves" }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => null)
    const action = body?.action
    const reservaId = Number(body?.reservaId)
    const habitacionId = Number(body?.habitacionId)
    const llaveId = Number(body?.llaveId)

    if (action === "emitir") {
      if (!Number.isInteger(reservaId) || reservaId <= 0 || !Number.isInteger(habitacionId) || habitacionId <= 0) {
        return NextResponse.json({ ok: false, error: "Datos inválidos" }, { status: 400 })
      }
      const res = await emitirLlaveVirtual(auth.auth.empresaId, reservaId, habitacionId)
      if (!res.ok) {
        return NextResponse.json({ ok: false, error: "No se pudo emitir la llave" }, { status: 400 })
      }
      return NextResponse.json({ ok: true, pinCode: res.pinCode })
    }

    if (action === "revocar") {
      if (!Number.isInteger(llaveId) || llaveId <= 0) {
        return NextResponse.json({ ok: false, error: "Datos inválidos" }, { status: 400 })
      }
      const res = await revocarLlaveVirtual(auth.auth.empresaId, llaveId)
      if (!res.ok) {
        return NextResponse.json({ ok: false, error: "No se pudo revocar la llave" }, { status: 400 })
      }
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ ok: false, error: "Acción no válida" }, { status: 400 })
  } catch {
    return NextResponse.json({ ok: false, error: "No se pudo gestionar la llave" }, { status: 500 })
  }
}
