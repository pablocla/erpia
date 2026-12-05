import { prisma } from "@/lib/prisma"
import { getAnalystEmpresaScope } from "@/lib/auth/claver-analyst"
import { getEmpresaReadiness } from "@/lib/ops/readiness-service"
import { ANALYST_PLAYBOOKS } from "@/lib/ops/analyst-playbooks"
import { CLAVER_OPS_SERVICES } from "@/lib/ops/ops-services-catalog"

function db() {
  return prisma as any
}

export async function getSuperAdminFleetDashboard(analystEmail: string) {
  const scope = await getAnalystEmpresaScope(analystEmail)
  const baseWhere: Record<string, unknown> = {
    isPrewarmedDemo: false,
    NOT: [
      { email: { startsWith: "demo-" } },
      { email: { startsWith: "prewarm-" } },
      { email: { endsWith: "@demo.invalid" } },
    ],
  }
  const where =
    scope.mode === "assigned"
      ? { ...baseWhere, id: { in: scope.empresaIds } }
      : baseWhere

  const empresas = await db().empresa.findMany({
    where,
    select: { id: true, nombre: true, rubro: true, planHosting: true },
    orderBy: { nombre: "asc" },
    take: 50,
  })

  const empresaIds = empresas.map((e: { id: number }) => e.id)

  // Batch queries en 3 llamadas totales para no saturar el connection pool de Prisma
  const [tareasGroups, skusGroups, entornosErrorGroups] =
    empresaIds.length > 0
      ? await Promise.all([
          db().marketplaceTareaAnalista.groupBy({
            by: ["empresaId"],
            where: {
              empresaId: { in: empresaIds },
              estado: { in: ["pendiente", "en_curso", "escalada"] },
            },
            _count: { _all: true },
          }),
          db().suscripcionModulo.groupBy({
            by: ["empresaId"],
            where: { empresaId: { in: empresaIds }, activo: true },
            _count: { _all: true },
          }),
          db().tenantEntorno.groupBy({
            by: ["empresaId"],
            where: { empresaId: { in: empresaIds }, estado: "error" },
            _count: { _all: true },
          }),
        ])
      : [[], [], []]

  const tareasMap = new Map<number, number>(
    tareasGroups.map((g: { empresaId: number; _count: { _all: number } }) => [
      g.empresaId,
      g._count._all,
    ]),
  )
  const skusMap = new Map<number, number>(
    skusGroups.map((g: { empresaId: number; _count: { _all: number } }) => [
      g.empresaId,
      g._count._all,
    ]),
  )
  const entornosErrorMap = new Map<number, number>(
    entornosErrorGroups.map((g: { empresaId: number; _count: { _all: number } }) => [
      g.empresaId,
      g._count._all,
    ]),
  )

  const tenantRows = []
  for (const e of empresas) {
    let readinessScore = 0
    let listoGoLive = false
    try {
      const readiness = await getEmpresaReadiness(e.id)
      readinessScore = readiness.score
      listoGoLive = readiness.listoGoLive
    } catch (err) {
      console.error(`[superadmin-dashboard] readiness fallback empresaId=${e.id}:`, err)
    }

    tenantRows.push({
      id: e.id,
      nombre: e.nombre,
      rubro: e.rubro,
      planHosting: e.planHosting,
      readinessScore,
      listoGoLive,
      tareasPendientes: tareasMap.get(e.id) ?? 0,
      skusActivos: skusMap.get(e.id) ?? 0,
      entornosError: entornosErrorMap.get(e.id) ?? 0,
    })
  }

  const totales = {
    tenants: tenantRows.length,
    readinessPromedio:
      tenantRows.length > 0
        ? Math.round(tenantRows.reduce((s, t) => s + t.readinessScore, 0) / tenantRows.length)
        : 0,
    listosGoLive: tenantRows.filter((t) => t.listoGoLive).length,
    tareasPendientes: tenantRows.reduce((s, t) => s + t.tareasPendientes, 0),
    entornosEnError: tenantRows.reduce((s, t) => s + t.entornosError, 0),
    skusActivosTotal: tenantRows.reduce((s, t) => s + t.skusActivos, 0),
  }

  return {
    scope: scope.mode,
    totales,
    tenants: tenantRows.sort((a, b) => a.readinessScore - b.readinessScore),
    playbooks: ANALYST_PLAYBOOKS,
    servicios: CLAVER_OPS_SERVICES,
  }
}
