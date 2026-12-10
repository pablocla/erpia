import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { esCreadorAcademy } from "@/lib/academy/roles"

export async function guardAcademy(request: NextRequest, mutacion: boolean) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth
  if (mutacion && !esCreadorAcademy(auth.auth.rol)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Solo el dueño o un administrador puede modificar la academia" },
        { status: 403 },
      ),
    }
  }
  return auth
}
