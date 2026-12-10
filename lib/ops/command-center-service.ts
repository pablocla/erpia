import { prisma } from "@/lib/prisma"
import { getAnalystEmpresaScope } from "@/lib/auth/claver-analyst"
import { getPlataformaMetricas } from "@/lib/ops/ops-metrics-service"
import { getFleetBilling } from "@/lib/ops/tenant-billing-service"
import { getSuperAdminFleetDashboard } from "@/lib/ops/superadmin-dashboard-service"
import { getMetricasTorreImplementacion } from "@/lib/ops/implementacion-service"
import { getPipelineResumen, listComercialLeads } from "@/lib/ops/comercial-pipeline-service"
import { countRelevamientosSemana } from "@/lib/ops/comercial-relevamiento-service"
import { getCeoRoadmapState } from "@/lib/ops/ceo-task-service"
import { generarCeoAlerts } from "@/lib/ops/ceo-alerts-service"
import { computeFocoHoy } from "@/lib/ops/ceo-focus-service"
import { CEO_METAS_F1, CEO_RUTINA_DIARIA } from "@/lib/ops/ceo-roadmap-catalog"
import { listWebRegistrations } from "@/lib/ops/web-registrations-service"
import { countConsultasWeb7d, listConsultasWebRecientes } from "@/lib/comercial/ventas-consulta-service"
import { countPendientesUpgradeArca, listPendientesUpgradeArca } from "@/lib/comercial/implementacion-arca"
import { getPropiedadFleetKpis } from "@/lib/ops/tenant-propiedad-service"
import { getVisitorInsights } from "@/lib/analytics/visitor-insights"
import { getOwnerAlertChannelsStatus } from "@/lib/ops/owner-live-alerts"

function db() {
  return prisma as any
}

const WEEK_AGO = () => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

function contarClientesPagos(
  leads: { etapa: string }[],
): number {
  return leads.filter((l) => l.etapa === "cerrado" || l.etapa === "provisionado").length
}

export async function getCommandCenter(analystEmail: string) {
  const scope = await getAnalystEmpresaScope(analystEmail)
  const empresaIds = scope.mode === "assigned" ? scope.empresaIds : undefined

  // Batch 1: Métricas de plataforma y fleet
  const [metricas, fleet, billing] = await Promise.all([
    getPlataformaMetricas(analystEmail).catch(() => ({
      scope: "all" as const,
      clientes: 0,
      entornosEnError: 0,
      jobs30d: { porEstado: {}, porTipo: {} },
      pipelines30d: {},
      tickets: {},
      mttrHoras: 0,
      slaVencidos: 0,
      generadoAt: new Date().toISOString(),
    })),
    getSuperAdminFleetDashboard(analystEmail).catch(() => ({
      scope: "all" as const,
      totales: {
        tenants: 0,
        readinessPromedio: 0,
        listosGoLive: 0,
        tareasPendientes: 0,
        entornosEnError: 0,
        skusActivosTotal: 0,
      },
      tenants: [],
      playbooks: [],
      servicios: [],
    })),
    getFleetBilling(analystEmail).catch(() => ({
      rows: [],
      pagosRecientesMp: [],
      totales: {
        tenants: 0,
        mrrTotalArs: 0,
        mrrRealArs: 0,
        mrrTeoricoFlotaArs: 0,
        conSuperAdmin: 0,
        realesTotal: 0,
        realesPagosMp: 0,
        realesPagosManual: 0,
        realesPagosTotal: 0,
        realesMpPendiente: 0,
        realesEnTrial: 0,
        realesSinPago: 0,
        demosAuto: 0,
      },
    })),
  ])

  // Batch 2: Torre de implementación y pipeline comercial
  const [implementacion, pipelineResumen, leads] = await Promise.all([
    getMetricasTorreImplementacion(empresaIds).catch(() => ({
      activos: 0,
      atrasados: 0,
      sinPackOnboard: 0,
      avancePromedio: 0,
      porFase: {},
    })),
    getPipelineResumen().catch(() => ({
      activos: 0,
      valorPipelineArs: 0,
      porEtapa: {} as Record<string, { count: number; valor: number }>,
      proximasAcciones: [] as {
        id: number
        nombre: string
        negocio: string | null
        etapa: string
        proximaAccion: string | null
        proximaFecha: string | null
      }[],
    })),
    listComercialLeads().catch(() => []),
  ])

  // Batch 3: Registros web, consultas comerciales y tráfico en vivo
  const [altasWeb, consultasWeb7d, consultasWeb, propiedadKpis, upgradesArca, upgradesArcaTotal, visitorInsights] = await Promise.all([
    listWebRegistrations(analystEmail, { take: 12 }).catch(() => ({
      rows: [],
      resumen: {
        total: 0,
        enTrial: 0,
        registrosWeb7d: 0,
        demos7d: 0,
        trialsPorVencer: 0,
      },
    })),
    countConsultasWeb7d().catch(() => 0),
    listConsultasWebRecientes(8).catch(() => []),
    getPropiedadFleetKpis(empresaIds).catch(() => ({
      tenantsPropiedad: 0,
      sinLiquidarMes: 0,
      checklistIncompleto: 0,
      morososActivos: 0,
    })),
    listPendientesUpgradeArca().catch(() => []),
    countPendientesUpgradeArca().catch(() => 0),
    getVisitorInsights(7).catch(() => null),
  ])

  const leadsCerradosCrm = contarClientesPagos(leads)
  const clientesPagos = billing.totales.realesPagosTotal ?? 0
  const realesTotal = billing.totales.realesTotal ?? fleet.totales.tenants
  const demosAuto = billing.totales.demosAuto ?? 0
  const realesPagosMp = billing.totales.realesPagosMp ?? 0
  const clientesPagosDetalle = (billing.rows ?? [])
    .filter((r: any) => r.esPagoReal)
    .map((r: any) => ({
      empresaId: r.empresaId as number,
      nombre: r.nombre as string,
      email: (r.email ?? null) as string | null,
      plan: r.plan as string,
      mrrRealArs: (r.mrrRealArs ?? r.mrrTotalArs ?? 0) as number,
      mpSubscriptionStatus: (r.mpSubscriptionStatus ?? null) as string | null,
      mpSubscriptionId: (r.mpSubscriptionId ?? null) as string | null,
      mpEstadoLabel: (r.mpEstadoLabel ?? "Pago confirmado") as string,
      ultimoPagoMp: r.ultimoPagoMp ?? null,
    }))
  const relevamientosSemana = await countRelevamientosSemana().catch(() => 0)
  const leadsEnTrial = leads.filter((l) => l.etapa === "trial").length
  const semana = WEEK_AGO()
  const leadsVisitaSemana = leads.filter(
    (l) => l.etapa !== "descartado" && new Date(l.createdAt) >= semana,
  ).length

  const followupsVencidos = leads.filter(
    (l) =>
      l.proximaFecha &&
      new Date(l.proximaFecha) < new Date() &&
      !["descartado", "provisionado"].includes(l.etapa),
  )

  const roadmap = await getCeoRoadmapState(analystEmail, clientesPagos).catch(() => ({
    faseActual: "f0" as const,
    fases: [],
    tareas: [],
    pendientes: [],
    completadas: 0,
    total: 0,
  }))

  const setupCompleto = roadmap.fases.find((f) => f.id === "f0")?.porcentaje === 100

  const alerts = generarCeoAlerts({
    clientesPagos,
    pipelineActivos: pipelineResumen.activos,
    leadsEnTrial,
    leadsVisitaSemana,
    followupsVencidos: followupsVencidos.length,
    entornosEnError: metricas.entornosEnError,
    setupCompleto,
    tareasCriticasPendientes: roadmap.pendientes.filter((t) => t.prioridad === "critica"),
    faseActual: roadmap.faseActual,
    mrrTotalArs: billing.totales.mrrTotalArs,
  })

  const focoHoy = computeFocoHoy({
    tareasPendientes: roadmap.pendientes,
    alerts,
    followupsVencidos: followupsVencidos.map((l) => ({ id: l.id, nombre: l.nombre })),
    clientesPagos,
  })

  let ordenesRecientes: {
    id: number
    razonSocial: string
    estado: string
    createdAt: string
    empresaId?: number
  }[] = []

  try {
    const ordenes = await db().ordenProvision.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        razonSocial: true,
        estado: true,
        createdAt: true,
        empresaId: true,
      },
    })
    ordenesRecientes = ordenes.map((o: Record<string, unknown>) => ({
      id: o.id as number,
      razonSocial: o.razonSocial as string,
      estado: o.estado as string,
      createdAt: new Date(o.createdAt as string).toISOString(),
      empresaId: (o.empresaId as number | undefined) ?? undefined,
    }))
  } catch {
    ordenesRecientes = []
  }

  const tenantsEnRiesgo = fleet.tenants
    .filter((t) => t.entornosError > 0 || !t.listoGoLive || t.tareasPendientes > 3)
    .slice(0, 6)

  return {
    generadoAt: new Date().toISOString(),
    operador: analystEmail,
    scope: scope.mode,
    kpis: {
      mrrTotalArs: billing.totales.mrrTotalArs,
      tenants: fleet.totales.tenants,
      clientesPagos,
      realesTotal,
      demosAuto,
      realesPagosMp,
      leadsCerradosCrm,
      entornosEnError: metricas.entornosEnError,
      slaVencidos: metricas.slaVencidos,
      mttrHoras: metricas.mttrHoras,
      readinessPromedio: fleet.totales.readinessPromedio,
      listosGoLive: fleet.totales.listosGoLive,
      tareasMarketplace: fleet.totales.tareasPendientes,
      implementacionActivos: implementacion.activos,
      implementacionAtrasados: implementacion.atrasados,
      pipelineActivos: pipelineResumen.activos,
      valorPipelineArs: pipelineResumen.valorPipelineArs,
      leadsEnTrial,
      visitasSemana: leadsVisitaSemana,
      relevamientosSemana,
      altasEnTrial: altasWeb.resumen.enTrial,
      registrosWeb7d: altasWeb.resumen.registrosWeb7d,
      demosRubro7d: altasWeb.resumen.demos7d,
      trialsPorVencer: altasWeb.resumen.trialsPorVencer,
      consultasWeb7d,
      upgradesArcaPendientes: upgradesArcaTotal,
      tenantsPropiedad: propiedadKpis.tenantsPropiedad,
      propiedadSinLiquidar: propiedadKpis.sinLiquidarMes,
      propiedadChecklistIncompleto: propiedadKpis.checklistIncompleto,
      propiedadMorososActivos: propiedadKpis.morososActivos,
    },
    mando: {
      focoHoy,
      alerts,
      roadmap,
      rutinaDiaria: CEO_RUTINA_DIARIA,
      metasF1: {
        ...CEO_METAS_F1,
        progreso: {
          visitasSemana: leadsVisitaSemana,
          trials: leadsEnTrial,
          conversiones: clientesPagos,
        },
      },
    },
    comercial: {
      resumen: pipelineResumen,
      leads,
      upgradesArca: upgradesArca.slice(0, 8).map((u) => ({
        id: u.id,
        nombre: u.nombre,
        negocio: u.negocio,
        email: u.email,
        telefono: u.telefono,
        proximaFecha: u.proximaFecha,
        proximaAccion: u.proximaAccion,
        empresaId: u.empresaId,
        empresaNombre: u.empresaNombre,
      })),
      consultasWeb: consultasWeb.map((c) => ({
        id: c.id,
        nombre: c.nombre,
        email: c.email,
        telefono: c.telefono,
        negocio: c.negocio,
        rubro: c.rubro,
        etapa: c.etapa,
        proximaAccion: c.proximaAccion,
        createdAt: c.createdAt,
        notas: c.notas,
      })),
    },
    operaciones: {
      ordenesRecientes,
      tenantsEnRiesgo,
      implementacion,
      clientesPagosDetalle,
      mpPendientesCount: billing.totales.realesMpPendiente ?? 0,
      altasRecientes: altasWeb.rows.map((r) => ({
        empresaId: r.empresaId,
        nombre: r.nombre,
        origenLabel: r.origenLabel,
        diasDesdeAlta: r.diasDesdeAlta,
        trialDiasRestantes: r.trial?.activo ? r.trial.diasRestantes : null,
        trialVencido: r.trial?.expirado ?? false,
        skusActivos: r.skusActivos,
        mrrArs: r.mrrArs,
        esDemoCompartida: r.esDemoCompartida,
      })),
    },
    trafico: visitorInsights,
    alertChannels: getOwnerAlertChannelsStatus(),
    recursos: [
      {
        titulo: "Relevamiento de visita",
        href: "/claver-cloud/comercial/relevamientos",
        descripcion: "Cargar devolución del local después de cada visita",
      },
      {
        titulo: "Playbook vendedor en calle",
        href: "/dashboard/documentacion/comercial/roadmap-venta-vendedor",
        descripcion: "Speech, visitas retail y roadmap monotributo",
      },
      {
        titulo: "Nueva organización",
        href: "/claver-cloud/provisioning/new",
        descripcion: "Provisionar tenant tras cerrar venta",
      },
      {
        titulo: "Enganches comerciales",
        href: "/dashboard/documentacion/marketplace/12-enganches-comerciales",
        descripcion: "Precios y paquetes del marketplace",
      },
      {
        titulo: "Sitio comercial Claver",
        href: "/claver",
        descripcion: "Landing matriz y ecommerce",
      },
      {
        titulo: "Consultas web",
        href: "/claver/contacto",
        descripcion: "Formulario público de ventas y demos",
      },
    ],
  }
}