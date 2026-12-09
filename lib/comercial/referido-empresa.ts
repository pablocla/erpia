/**
 * Referidos "técnico a técnico" (G-06 / CLV-09 polish).
 *
 * El footer de /p/trabajo/[token] enlaza a /login/register?activar=oficios&ref=EMP_{empresaId}.
 * Ese `ref` NO es un código de partner: `assignReferralToEmpresa` busca un PartnerProfile y, si no existe,
 * no guarda nada → la atribución se perdía. Acá se reconoce el formato `EMP_{id}` y se registra el origen
 * en ParametroFiscal de la empresa NUEVA (clave `signup_referido_empresa`), sin tocar `referredByPartnerId`
 * ni generar comisiones (no hay schema nuevo).
 */
import { prisma } from "@/lib/prisma"

export const REF_EMPRESA_PREFIJO = "EMP_"
export const CLAVE_SIGNUP_REFERIDO_EMPRESA = "signup_referido_empresa"

/** `EMP_12` / `emp_12` → 12. Cualquier otra cosa (códigos de partner, basura) → null. */
export function parseRefEmpresa(ref: string | null | undefined): number | null {
  const m = /^EMP_(\d{1,9})$/i.exec((ref ?? "").trim())
  if (!m) return null
  const id = Number(m[1])
  return Number.isInteger(id) && id > 0 ? id : null
}

export function formatRefEmpresa(empresaId: number): string {
  return `${REF_EMPRESA_PREFIJO}${empresaId}`
}

export type RegistrarReferidoEmpresaResult =
  | { registrado: true; referidorEmpresaId: number }
  | { registrado: false; motivo: "formato" | "auto_referido" | "referidor_inexistente" | "ya_registrado" }

/**
 * Registra que `nuevaEmpresaId` se dio de alta desde el link viral de `referidorEmpresaId`.
 * - Solo acepta `EMP_{id}` bien formado.
 * - El referidor tiene que existir y estar activo (no se registran ids inventados).
 * - Nadie se auto-refiere.
 * - Idempotente: si ya hay un referido registrado para la empresa nueva, no se pisa (first-touch).
 */
export async function registrarReferidoEmpresa(
  nuevaEmpresaId: number,
  ref: string | null | undefined,
): Promise<RegistrarReferidoEmpresaResult> {
  const referidorEmpresaId = parseRefEmpresa(ref)
  if (!referidorEmpresaId) return { registrado: false, motivo: "formato" }
  if (referidorEmpresaId === nuevaEmpresaId) return { registrado: false, motivo: "auto_referido" }

  const referidor = await prisma.empresa.findFirst({
    where: { id: referidorEmpresaId, activo: true, deletedAt: null },
    select: { id: true },
  })
  if (!referidor) return { registrado: false, motivo: "referidor_inexistente" }

  const existente = await prisma.parametroFiscal.findFirst({
    where: { empresaId: nuevaEmpresaId, clave: CLAVE_SIGNUP_REFERIDO_EMPRESA },
    select: { id: true },
  })
  if (existente) return { registrado: false, motivo: "ya_registrado" }

  await prisma.parametroFiscal.create({
    data: {
      empresaId: nuevaEmpresaId,
      clave: CLAVE_SIGNUP_REFERIDO_EMPRESA,
      pais: "AR",
      valor: referidorEmpresaId,
      descripcion: `referido_por_empresa:${referidorEmpresaId}|ref:${formatRefEmpresa(referidorEmpresaId)}`,
      categoria: "comercial",
    },
  })
  return { registrado: true, referidorEmpresaId }
}
