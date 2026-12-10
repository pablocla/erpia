export function referenciaAcademy(empresaId: number, matriculaId: number): string {
  return `ACAD_${empresaId}_${matriculaId}`
}

export function parseReferenciaAcademy(ref: string | null | undefined): { empresaId: number; matriculaId: number } | null {
  if (!ref) return null
  const match = /^ACAD_(\d+)_(\d+)$/.exec(ref.trim())
  if (!match) return null
  const empresaId = Number(match[1])
  const matriculaId = Number(match[2])
  if (!Number.isInteger(empresaId) || !Number.isInteger(matriculaId) || empresaId <= 0 || matriculaId <= 0) {
    return null
  }
  return { empresaId, matriculaId }
}
