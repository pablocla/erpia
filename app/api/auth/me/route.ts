import { type NextRequest, NextResponse } from "next/server"
import { AuthService } from "@/lib/auth/auth-service"
import { getAuthContext } from "@/lib/auth/empresa-guard"

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response

    const authService = new AuthService()
    const usuario = await authService.obtenerUsuario(auth.auth.userId)

    if (!usuario || usuario.empresaId !== auth.auth.empresaId) {
      return NextResponse.json({ error: "No encontrado" }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      usuario,
    })
  } catch (error) {
    console.error("Error al obtener usuario:", error)
    return NextResponse.json({ error: "Error al obtener usuario" }, { status: 500 })
  }
}
