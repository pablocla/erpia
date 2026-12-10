import { prisma } from "@/lib/prisma"
import { getAnalystEmpresaScope } from "@/lib/auth/claver-analyst"
import { getTenantPlan, TENANT_PLAN_LIMITS, type TenantPlanId } from "@/lib/ops/tenant-plan-service"
import {
  classifyTenantBilling,
  sortBillingCategoryOrder,
  type TenantBillingCategory,
} from "@/lib/ops/tenant-classification"

function db() {
  return prisma as any
}

export interface MpPaymentRecord {
  id: string
  empresaId: number
  empresaNombre: string
  email: string | null
  fecha: string
  montoArs: number
  periodo: string | null
  estado: string
  mpSubscriptionId: string | null
  origen: "comprobante_suscripcion" | "mp_ultimo_pago"
}

export interface TenantBillingRow {
  empresaId: number
  nombre: string
  email: string | null
  cuit: string
  rubro: string
  createdAt: string
  plan: TenantPlanId
  mrrSkusArs: number
  mrrPlanArs: number
  mrrTotalArs: number
  mrrRealArs: number
  skusActivos: number
  limiteSkus: number
  opsSuperAdmin: boolean
  mpSubscriptionId: string | null
  mpSubscriptionStatus: string | null
  mpEstadoLabel: string
  trialExpiresAt: string | null
  trialActivo: boolean
  esDemo: boolean
  esReal: boolean
  esPagoReal: boolean
  categoria: TenantBillingCategory
  pagosMpCount: number
  ultimoPagoMp: {
    fecha: string
    montoArs: number
    periodo: string | null
    estado: string
  } | null
}

function parseTrialDate(empresaTrial: Date | null | undefined, paramTrial: string | null | undefined): Date | null {
  if (empresaTrial) return new Date(empresaTrial)
  if (!paramTrial) return null
  const parsed = new Date(paramTrial)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function parseSuscripcionCbte(row: {
  id: number
  empresaId: number
  clave: string
  valor: unknown
  descripcion: string | null
  createdAt: Date
}, empresaNombre: string, email: string | null, mpSubscriptionId: string | null): MpPaymentRecord {
  let meta: Record<string, unknown> = {}
  if (row.descripcion) {
    try {
      meta = JSON.parse(row.descripcion) as Record<string, unknown>
    } catch {
      meta = {}
    }
  }
  const periodo =
    typeof meta.periodo === "string"
      ? meta.periodo
      : row.clave.startsWith("suscripcion_cbte:")
        ? row.clave.slice("suscripcion_cbte:".length)
        : null
  const fecha =
    typeof meta.emitidoAt === "string"
      ? meta.emitidoAt
      : typeof meta.creadoAt === "string"
        ? meta.creadoAt
        : new Date(row.createdAt).toISOString()
  const monto = Number(meta.total ?? row.valor ?? 0)
  const estado = typeof meta.estado === "string" ? meta.estado : "pendiente"

  return {
    id: `cbte-${row.id}`,
    empresaId: row.empresaId,
    empresaNombre,
    email,
    fecha,
    montoArs: Number.isFinite(monto) ? monto : 0,
    periodo,
    estado,
    mpSubscriptionId,
    origen: "comprobante_suscripcion",
  }
}

export async function getTenantBilling(empresaId: number): Promise<TenantBillingRow> {
  const [empresa, plan, subs, params] = await Promise.all([
    db().empresa.findUnique({
      where: { id: empresaId },
      select: {
        id: true,
        nombre: true,
        cuit: true,
        email: true,
        rubro: true,
        createdAt: true,
        mpSubscriptionId: true,
        mpSubscriptionStatus: true,
        trialExpiresAt: true,
        usuarios: {
          where: { activo: true, rol: { in: ["administrador", "dueno", "admin"] } },
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { email: true },
        },
      },
    }),
    getTenantPlan(empresaId),
    db().suscripcionModulo.findMany({
      where: { empresaId, activo: true },
      select: { sku: true },
    }),
    db().parametroFiscal.findMany({
      where: {
        empresaId,
        OR: [
          { clave: { in: ["signup_origen", "demo_industry_id", "trial_expires_at", "mp_ultimo_pago"] } },
          { categoria: "suscripcion_cbte" },
        ],
      },
      orderBy: { createdAt: "desc" },
    }),
  ])
  if (!empresa) throw new Error("Empresa no encontrada")

  const skus = subs.map((s: { sku: string }) => s.sku)
  const comerciales = skus.length
    ? await db().productoComercial.findMany({
        where: { sku: { in: skus } },
        select: { sku: true, precioArs: true },
      })
    : []
  const precioMap = new Map(comerciales.map((p: { sku: string; precioArs: number }) => [p.sku, p.precioArs]))
  const mrrSkus = skus.reduce((sum: number, sku: string) => sum + Number(precioMap.get(sku) ?? 0), 0)
  const opsSuperAdmin = skus.includes("ops.claver_superadmin")
  const mrrTotal = mrrSkus + plan.precioBaseArs

  const paramByClave = new Map<string, { descripcion: string | null; createdAt: Date }>()
  const cbtes: any[] = []
  for (const p of params as any[]) {
    if (p.categoria === "suscripcion_cbte") cbtes.push(p)
    else paramByClave.set(p.clave, p)
  }

  const adminEmail = empresa.usuarios?.[0]?.email ?? null
  const resolvedEmail = empresa.email ?? adminEmail
  const trialDate = parseTrialDate(empresa.trialExpiresAt, paramByClave.get("trial_expires_at")?.descripcion)
  const trialActivo = Boolean(trialDate && trialDate.getTime() > Date.now())
  const mpUltimoPago = paramByClave.get("mp_ultimo_pago")?.descripcion ?? null

  const payments: MpPaymentRecord[] = cbtes.map((c) =>
    parseSuscripcionCbte(c, empresa.nombre, resolvedEmail, empresa.mpSubscriptionId ?? null),
  )
  if (payments.length === 0 && (mpUltimoPago || empresa.mpSubscriptionStatus === "authorized")) {
    payments.push({
      id: `mp-${empresa.id}`,
      empresaId: empresa.id,
      empresaNombre: empresa.nombre,
      email: resolvedEmail,
      fecha: mpUltimoPago || new Date(empresa.createdAt).toISOString(),
      montoArs: mrrTotal,
      periodo: null,
      estado: empresa.mpSubscriptionStatus ?? "authorized",
      mpSubscriptionId: empresa.mpSubscriptionId ?? null,
      origen: "mp_ultimo_pago",
    })
  }

  const classification = classifyTenantBilling({
    nombre: empresa.nombre,
    cuit: empresa.cuit,
    email: empresa.email,
    usuarioEmail: adminEmail,
    signupOrigen: paramByClave.get("signup_origen")?.descripcion ?? null,
    demoIndustryId: paramByClave.get("demo_industry_id")?.descripcion ?? null,
    mpSubscriptionStatus: empresa.mpSubscriptionStatus ?? null,
    trialActivo,
    pagosConfirmadosCount: payments.length,
  })

  const latestPayment = payments[0] ?? null

  return {
    empresaId,
    nombre: empresa.nombre,
    email: resolvedEmail,
    cuit: empresa.cuit,
    rubro: empresa.rubro,
    createdAt: new Date(empresa.createdAt).toISOString(),
    plan: plan.id,
    mrrSkusArs: mrrSkus,
    mrrPlanArs: plan.precioBaseArs,
    mrrTotalArs: mrrTotal,
    mrrRealArs: classification.esPagoReal ? mrrTotal : 0,
    skusActivos: skus.length,
    limiteSkus: plan.maxSkusActivos,
    opsSuperAdmin,
    mpSubscriptionId: empresa.mpSubscriptionId ?? null,
    mpSubscriptionStatus: empresa.mpSubscriptionStatus ?? null,
    mpEstadoLabel: classification.mpEstadoLabel,
    trialExpiresAt: trialDate ? trialDate.toISOString() : null,
    trialActivo,
    esDemo: classification.esDemo,
    esReal: classification.esReal,
    esPagoReal: classification.esPagoReal,
    categoria: classification.categoria,
    pagosMpCount: payments.length,
    ultimoPagoMp: latestPayment
      ? {
          fecha: latestPayment.fecha,
          montoArs: latestPayment.montoArs,
          periodo: latestPayment.periodo,
          estado: latestPayment.estado,
        }
      : null,
  }
}

export async function getFleetBilling(analystEmail: string) {
  const scope = await getAnalystEmpresaScope(analystEmail)
  const scopeWhere = scope.mode === "assigned" ? { id: { in: scope.empresaIds } } : {}

  const empresas = await db().empresa.findMany({
    where: { ...scopeWhere, deletedAt: null },
    select: {
      id: true,
      nombre: true,
      cuit: true,
      email: true,
      rubro: true,
      createdAt: true,
      mpSubscriptionId: true,
      mpSubscriptionStatus: true,
      trialExpiresAt: true,
      usuarios: {
        where: { activo: true, rol: { in: ["administrador", "dueno", "admin"] } },
        orderBy: { createdAt: "asc" },
        take: 1,
        select: { email: true },
      },
    },
    orderBy: { createdAt: "desc" },
  })

  const empresaIds = empresas.map((e: { id: number }) => e.id)
  if (empresaIds.length === 0) {
    return {
      planes: TENANT_PLAN_LIMITS,
      rows: [] as TenantBillingRow[],
      pagosRecientesMp: [] as MpPaymentRecord[],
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
    }
  }

  const [proyectos, subsAll, comerciales, paramsAll] = await Promise.all([
    db().proyectoImplementacion.findMany({
      where: { empresaId: { in: empresaIds } },
      select: { empresaId: true, metadata: true },
    }),
    db().suscripcionModulo.findMany({
      where: { empresaId: { in: empresaIds }, activo: true },
      select: { empresaId: true, sku: true },
    }),
    db().productoComercial.findMany({
      select: { sku: true, precioArs: true },
    }),
    db().parametroFiscal.findMany({
      where: {
        empresaId: { in: empresaIds },
        OR: [
          { clave: { in: ["signup_origen", "demo_industry_id", "trial_expires_at", "mp_ultimo_pago"] } },
          { categoria: "suscripcion_cbte" },
        ],
      },
      orderBy: { createdAt: "desc" },
    }),
  ])

  const precioMap = new Map<string, number>(
    comerciales.map((p: { sku: string; precioArs: number }) => [p.sku, Number(p.precioArs ?? 0)]),
  )

  const planByEmpresa = new Map<number, TenantPlanId>()
  for (const p of proyectos as any[]) {
    const meta = (p.metadata ?? {}) as Record<string, unknown>
    const planId = meta.planComercial as TenantPlanId | undefined
    if (planId && TENANT_PLAN_LIMITS[planId]) planByEmpresa.set(p.empresaId, planId)
  }

  const skusByEmpresa = new Map<number, string[]>()
  for (const s of subsAll as { empresaId: number; sku: string }[]) {
    const arr = skusByEmpresa.get(s.empresaId) ?? []
    arr.push(s.sku)
    skusByEmpresa.set(s.empresaId, arr)
  }

  const paramsByEmpresa = new Map<number, Map<string, string | null>>()
  const cbtesByEmpresa = new Map<number, any[]>()
  for (const p of paramsAll as any[]) {
    if (p.categoria === "suscripcion_cbte") {
      const arr = cbtesByEmpresa.get(p.empresaId) ?? []
      arr.push(p)
      cbtesByEmpresa.set(p.empresaId, arr)
    } else {
      let m = paramsByEmpresa.get(p.empresaId)
      if (!m) {
        m = new Map<string, string | null>()
        paramsByEmpresa.set(p.empresaId, m)
      }
      m.set(p.clave, p.descripcion ?? null)
    }
  }

  const nowMs = Date.now()
  const pagosRecientesMp: MpPaymentRecord[] = []

  const rows: TenantBillingRow[] = empresas.map((e: any) => {
    const planId = planByEmpresa.get(e.id) ?? "Pro"
    const plan = TENANT_PLAN_LIMITS[planId]
    const skus = skusByEmpresa.get(e.id) ?? []
    const mrrSkus = skus.reduce((sum, sku) => sum + Number(precioMap.get(sku) ?? 0), 0)
    const opsSuperAdmin = skus.includes("ops.claver_superadmin")
    const mrrTotal = mrrSkus + plan.precioBaseArs

    const pm = paramsByEmpresa.get(e.id)
    const adminEmail = e.usuarios?.[0]?.email ?? null
    const resolvedEmail = e.email ?? adminEmail
    const trialDate = parseTrialDate(e.trialExpiresAt, pm?.get("trial_expires_at") ?? null)
    const trialActivo = Boolean(trialDate && trialDate.getTime() > nowMs)
    const mpUltimoPago = pm?.get("mp_ultimo_pago") ?? null

    const cbtes = cbtesByEmpresa.get(e.id) ?? []
    const companyPayments: MpPaymentRecord[] = cbtes.map((c) =>
      parseSuscripcionCbte(c, e.nombre, resolvedEmail, e.mpSubscriptionId ?? null),
    )
    if (companyPayments.length === 0 && (mpUltimoPago || e.mpSubscriptionStatus === "authorized")) {
      companyPayments.push({
        id: `mp-${e.id}`,
        empresaId: e.id,
        empresaNombre: e.nombre,
        email: resolvedEmail,
        fecha: mpUltimoPago || new Date(e.createdAt).toISOString(),
        montoArs: mrrTotal,
        periodo: null,
        estado: e.mpSubscriptionStatus ?? "authorized",
        mpSubscriptionId: e.mpSubscriptionId ?? null,
        origen: "mp_ultimo_pago",
      })
    }

    companyPayments.sort((a, b) => b.fecha.localeCompare(a.fecha))
    pagosRecientesMp.push(...companyPayments)

    const classification = classifyTenantBilling({
      nombre: e.nombre,
      cuit: e.cuit,
      email: e.email,
      usuarioEmail: adminEmail,
      signupOrigen: pm?.get("signup_origen") ?? null,
      demoIndustryId: pm?.get("demo_industry_id") ?? null,
      mpSubscriptionStatus: e.mpSubscriptionStatus ?? null,
      trialActivo,
      pagosConfirmadosCount: companyPayments.length,
    })

    const latestPayment = companyPayments[0] ?? null

    return {
      empresaId: e.id,
      nombre: e.nombre,
      email: resolvedEmail,
      cuit: e.cuit,
      rubro: e.rubro,
      createdAt: new Date(e.createdAt).toISOString(),
      plan: plan.id,
      mrrSkusArs: mrrSkus,
      mrrPlanArs: plan.precioBaseArs,
      mrrTotalArs: mrrTotal,
      mrrRealArs: classification.esPagoReal ? mrrTotal : 0,
      skusActivos: skus.length,
      limiteSkus: plan.maxSkusActivos,
      opsSuperAdmin,
      mpSubscriptionId: e.mpSubscriptionId ?? null,
      mpSubscriptionStatus: e.mpSubscriptionStatus ?? null,
      mpEstadoLabel: classification.mpEstadoLabel,
      trialExpiresAt: trialDate ? trialDate.toISOString() : null,
      trialActivo,
      esDemo: classification.esDemo,
      esReal: classification.esReal,
      esPagoReal: classification.esPagoReal,
      categoria: classification.categoria,
      pagosMpCount: companyPayments.length,
      ultimoPagoMp: latestPayment
        ? {
            fecha: latestPayment.fecha,
            montoArs: latestPayment.montoArs,
            periodo: latestPayment.periodo,
            estado: latestPayment.estado,
          }
        : null,
    }
  })

  rows.sort((a, b) => {
    const diff = sortBillingCategoryOrder(a.categoria) - sortBillingCategoryOrder(b.categoria)
    if (diff !== 0) return diff
    return b.createdAt.localeCompare(a.createdAt)
  })

  pagosRecientesMp.sort((a, b) => b.fecha.localeCompare(a.fecha))

  const reales = rows.filter((r) => r.esReal)
  const realesPagosMp = reales.filter((r) => r.categoria === "pago_mp").length
  const realesPagosManual = reales.filter((r) => r.categoria === "pago_manual").length
  const realesPagosTotal = realesPagosMp + realesPagosManual
  const mrrRealArs = rows.reduce((s, r) => s + r.mrrRealArs, 0)
  const mrrTeoricoFlotaArs = reales.reduce((s, r) => s + r.mrrTotalArs, 0)

  return {
    planes: TENANT_PLAN_LIMITS,
    rows,
    pagosRecientesMp: pagosRecientesMp.slice(0, 50),
    totales: {
      tenants: rows.length,
      mrrTotalArs: mrrRealArs,
      mrrRealArs,
      mrrTeoricoFlotaArs,
      conSuperAdmin: rows.filter((r) => r.opsSuperAdmin).length,
      realesTotal: reales.length,
      realesPagosMp,
      realesPagosManual,
      realesPagosTotal,
      realesMpPendiente: reales.filter((r) => r.categoria === "mp_pendiente_o_fallido").length,
      realesEnTrial: reales.filter((r) => r.categoria === "trial_activo").length,
      realesSinPago: reales.filter((r) => r.categoria === "sin_pago").length,
      demosAuto: rows.filter((r) => r.esDemo).length,
    },
  }
}
