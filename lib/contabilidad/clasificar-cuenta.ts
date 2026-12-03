import { extraerCodigoCuenta } from "@/lib/contabilidad/movimiento-builder"

export type TipoCuenta = "activo" | "pasivo" | "patrimonio" | "ingreso" | "egreso"

const TIPOS = new Set<TipoCuenta>(["activo", "pasivo", "patrimonio", "ingreso", "egreso"])

export function tipoPorPrefijo(codigo: string): TipoCuenta | null {
  if (codigo.startsWith("1")) return "activo"
  if (codigo.startsWith("2")) return "pasivo"
  if (codigo.startsWith("3")) return "patrimonio"
  if (codigo.startsWith("4")) return "ingreso"
  if (codigo.startsWith("5")) return "egreso"
  return null
}

export function resolverTipoCuenta(input: {
  label: string
  tipoPlan?: string | null
  codigoPlan?: string | null
}): { codigo: string; tipo: TipoCuenta } {
  const codigo = (input.codigoPlan || extraerCodigoCuenta(input.label)).trim()
  const tipoPlan = input.tipoPlan?.toLowerCase() as TipoCuenta | undefined
  if (tipoPlan && TIPOS.has(tipoPlan)) return { codigo, tipo: tipoPlan }
  return { codigo, tipo: tipoPorPrefijo(codigo) ?? "activo" }
}
