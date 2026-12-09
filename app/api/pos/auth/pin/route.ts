import { NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { AuthService } from "@/lib/auth/auth-service"
import {
  MAX_INTENTOS_PIN,
  VENTANA_BLOQUEO_MS,
  buscarUsuarioPorPin,
  intentosFallidosRecientes,
  ipDe,
  migrarPinAHash,
  registrarFalloPin,
} from "@/lib/pos/pin-cajero"

/**
 * Cambio rápido de cajero por PIN. Requiere una sesión válida (getAuthContext): sólo se buscan
 * usuarios de la empresa del token, así que el PIN de un usuario de otra empresa no sirve.
 *
 * - `Usuario.pinCode` se compara con bcrypt si es un hash (`$2...`); si está en texto plano y
 *   coincide, se re-guarda hasheado en este mismo login.
 * - 5 fallos en 15 min por usuario solicitante → 429.
 * - La respuesta no incluye el PIN ni el hash. El token emitido mantiene el mismo formato.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response

    let body: unknown = null
    try {
      body = await request.json()
    } catch {
      body = null
    }
    const pinCode = (body as { pinCode?: unknown } | null)?.pinCode

    if (pinCode === undefined || pinCode === null || pinCode === "") {
      return NextResponse.json({ error: "PIN requerido" }, { status: 400 })
    }
    if (typeof pinCode !== "string" || pinCode.length > 32) {
      return NextResponse.json({ error: "PIN inválido" }, { status: 400 })
    }

    const empresaId = auth.auth.empresaId

    if ((await intentosFallidosRecientes(auth.auth.userId)) >= MAX_INTENTOS_PIN) {
      return NextResponse.json(
        { error: "Demasiados intentos de PIN. Esperá 15 minutos.", codigo: "PIN_BLOQUEADO" },
        { status: 429, headers: { "Retry-After": String(Math.ceil(VENTANA_BLOQUEO_MS / 1000)) } },
      )
    }

    const encontrado = await buscarUsuarioPorPin(empresaId, pinCode)

    if (!encontrado) {
      await registrarFalloPin(auth.auth, ipDe(request))
      return NextResponse.json({ error: "PIN inválido" }, { status: 401 })
    }

    const { usuario, migrar } = encontrado
    if (migrar && usuario.pinCode) {
      try {
        await migrarPinAHash(empresaId, usuario.id, usuario.pinCode, pinCode)
      } catch (e) {
        // La migración es best-effort: no debe impedir el login; se reintenta en el próximo.
        console.error("[pos-pin] no se pudo migrar el PIN a hash", e)
      }
    }

    const authService = new AuthService()
    const token = await authService.generarToken({
      userId: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
      empresaId: usuario.empresaId,
    })

    return NextResponse.json({
      success: true,
      token,
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
        empresaId: usuario.empresaId,
      },
    })
  } catch (error) {
    console.error("Error en POS auth PIN:", error)
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 })
  }
}
