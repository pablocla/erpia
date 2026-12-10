import { prisma } from "@/lib/prisma"

function num(valor: unknown): number {
  return Number(valor ?? 0)
}

export async function resumenAcademy(empresaId: number) {
  const matriculas = await prisma.academyMatricula.findMany({
    where: { empresaId },
    select: {
      estado: true,
      cuotasPagas: true,
      cuotasTotales: true,
      montoTotal: true,
      moneda: true,
      referidoCodigo: true,
      curso: { select: { comisionAfiliadoPct: true, titulo: true } },
    },
  })

  let facturado = 0
  let enMora = 0
  let activos = 0
  const afiliados = new Map<string, { codigo: string; alumnos: number; comision: number }>()

  for (const row of matriculas) {
    const monto = num(row.montoTotal)
    const cuota = row.cuotasTotales > 0 ? monto / row.cuotasTotales : monto
    const cobrado = cuota * row.cuotasPagas
    if (row.estado === "activa") activos += 1
    if (row.estado === "pausada_mora") enMora += cobrado > 0 ? cuota : monto
    facturado += cobrado
    if (row.referidoCodigo && row.cuotasPagas > 0) {
      const pct = num(row.curso.comisionAfiliadoPct)
      const comision = Math.round(cobrado * (pct / 100) * 100) / 100
      const prev = afiliados.get(row.referidoCodigo) ?? { codigo: row.referidoCodigo, alumnos: 0, comision: 0 }
      prev.alumnos += 1
      prev.comision = Math.round((prev.comision + comision) * 100) / 100
      afiliados.set(row.referidoCodigo, prev)
    }
  }

  const topAfiliados = [...afiliados.values()].sort((a, b) => b.comision - a.comision).slice(0, 10)
  return {
    alumnosActivos: activos,
    facturacionCobrada: Math.round(facturado * 100) / 100,
    enMora: Math.round(enMora * 100) / 100,
    topAfiliados,
  }
}
