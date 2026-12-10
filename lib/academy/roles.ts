export function esCreadorAcademy(rol: string | null | undefined): boolean {
  if (!rol) return false
  const value = rol.trim().toLowerCase()
  return value === "dueno" || value === "administrador"
}
