import { NextResponse } from "next/server"
import type { AuthContext } from "@/lib/auth/empresa-guard"
import {
  type ModuloSistema,
  type Permiso,
  type RolSistema,
  ROLES_SISTEMA,
  getLimitesRol,
  tienePermiso,
} from "@/lib/auth/roles"

const ROLES_VALIDOS = new Set<string>(ROLES_SISTEMA.map((r) => r.codigo))

/** Normaliza aliases legacy (`admin`, `administrador`, `propietario`, `owner`, `superadmin`) a códigos `RolSistema`. */
export function normalizarRolSistema(rol: string | null | undefined): RolSistema | null {
  if (!rol) return null
  const r = rol.trim().toLowerCase()
  if (
    r === "admin" ||
    r === "administrador" ||
    r === "propietario" ||
    r === "owner" ||
    r === "superadmin"
  ) {
    return "dueno"
  }
  if (ROLES_VALIDOS.has(r)) {
    return r as RolSistema
  }
  return null
}

/**
 * Exige un permiso específico del catálogo de roles (`lib/auth/roles.ts`) en routes de servidor.
 * Devuelve `null` si está autorizado o `NextResponse` 403 si está denegado.
 */
export function requirePermiso(
  auth: Pick<AuthContext, "rol">,
  modulo: ModuloSistema,
  permiso: Permiso,
): NextResponse | null {
  const rolNormalizado = normalizarRolSistema(auth.rol)
  if (!rolNormalizado || !tienePermiso(rolNormalizado, modulo, permiso)) {
    return NextResponse.json(
      {
        error: "No tenés permiso para realizar esta operación. Consultá con un encargado o dueño.",
        codigo: "PERMISO_DENEGADO",
        modulo,
        permiso,
      },
      { status: 403 },
    )
  }
  return null
}

export function getLimitesPermiso(auth: Pick<AuthContext, "rol">, modulo: ModuloSistema) {
  const rolNormalizado = normalizarRolSistema(auth.rol)
  if (!rolNormalizado) return null
  return getLimitesRol(rolNormalizado, modulo)
}
