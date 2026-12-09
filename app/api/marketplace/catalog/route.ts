import { NextRequest, NextResponse } from "next/server"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { MARKETPLACE_CATALOG } from "@/lib/marketplace/marketplace-catalog"
import { AUTOPOOL_ENTRIES } from "@/lib/marketplace/autopool-manifest"
import { MARKETPLACE_BUNDLES } from "@/lib/marketplace/bundles"
import { getRunbook } from "@/lib/marketplace/product-runbooks"
import { getEmpresaCountry } from "@/lib/country/get-empresa-country"

function isEnabledForPais(item: unknown, pais: string): boolean {
  const paises = (item as { paisesHabilitados?: readonly string[] } | null)?.paisesHabilitados
  return !paises || paises.includes(pais)
}

export async function GET(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const [countryContext, suscripciones] = await Promise.all([
    getEmpresaCountry(auth.auth.empresaId),
    prisma.suscripcionModulo.findMany({
      where: { ...whereEmpresa(auth.auth.empresaId), activo: true },
      select: { sku: true, limiteEventosMes: true },
    }),
  ])

  const pais = countryContext.paisFiscal
  const suscripcionesMap = new Map(suscripciones.map((s) => [s.sku, s]))

  const catalog = MARKETPLACE_CATALOG
    .filter((item) => !item.paisesHabilitados || item.paisesHabilitados.includes(pais))
    .map((item) => {
      const sub = suscripcionesMap.get(item.sku)
      const runbook = getRunbook(item.sku)
      return {
        ...item,
        instalada: Boolean(sub),
        limiteActual: sub?.limiteEventosMes ?? null,
        provisionEstado: null,
        provisionJobId: null,
        activacionCliente: runbook?.activacionCliente ?? `Marketplace → Activar ${item.nombre}`,
      }
    })

  const autopool = AUTOPOOL_ENTRIES
    .filter((entry) => isEnabledForPais(entry, pais))
    .map((entry) => ({
      ...entry,
      instalada: suscripcionesMap.has(entry.sku),
      provisionEstado: null,
      provisionJobId: null,
    }))

  const bundles = MARKETPLACE_BUNDLES.filter((bundle) => isEnabledForPais(bundle, pais))

  return NextResponse.json({ catalog, autopool, bundles })
}
