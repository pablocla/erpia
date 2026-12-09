/**
 * Informa a AFIP los comprobantes emitidos offline con CAEA.
 */
import { prisma } from "@/lib/prisma"
import { AFIPSoapClient } from "./soap-client"
import { CAEAService } from "./caea-service"
import { getCaeaConfig } from "./caea-config"

/** Estado transitorio: comprobante reclamado por un proceso que lo está informando a AFIP. */
export const ESTADO_INFORMANDO = "caea_informando"
/** Si un claim queda más de este tiempo sin cerrarse, se considera abandonado y se libera. */
export const CLAIM_TTL_MS = 15 * 60_000

export interface InformarCaeaResult {
  informados: number
  errores: string[]
  ok: boolean
}

export async function informarComprobantesCaeaPendientes(
  empresaId: number,
  puntoVenta?: number,
): Promise<InformarCaeaResult> {
  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: {
      cuit: true,
      certificadoCRT: true,
      certificadoKEY: true,
      entornoAfip: true,
      caeaVigente: true,
    },
  })

  if (!empresa?.certificadoCRT || !empresa.certificadoKEY) {
    return { informados: 0, errores: ["Certificados AFIP no configurados"], ok: false }
  }

  // Liberar claims vencidos (proceso que murió a mitad de informar) para que se reintenten
  await prisma.factura.updateMany({
    where: {
      empresaId,
      estado: ESTADO_INFORMANDO,
      updatedAt: { lt: new Date(Date.now() - CLAIM_TTL_MS) },
    },
    data: { estado: "caea_emitida" },
  })

  // Todas las pendientes, de cualquier CAEA (también de quincenas anteriores). Cada una se informa con SU caea.
  const facturasOffline = await prisma.factura.findMany({
    where: {
      empresaId,
      modalidadAuth: "CAEA",
      caea: { not: null },
      estado: "caea_emitida",
      ...(puntoVenta ? { puntoVenta } : {}),
    },
    include: {
      cliente: true,
      lineas: true,
      tributos: true,
    },
    orderBy: [{ tipoCbte: "asc" }, { numero: "asc" }],
    take: 100,
  })

  if (facturasOffline.length === 0) {
    return { informados: 0, errores: [], ok: true }
  }

  const entorno = (empresa.entornoAfip as "homologacion" | "produccion") ?? "homologacion"
  const soapClient = new AFIPSoapClient(entorno)
  const caeaService = new CAEAService(entorno)
  const auth = await soapClient.authenticate(
    empresa.cuit,
    empresa.certificadoCRT,
    empresa.certificadoKEY,
    "wsfe",
  )

  const { mapCondicionIvaReceptor } = await import("./condicion-iva-afip")

  const ivaAfipId = (porcentaje: number): number => {
    const map: Record<number, number> = { 0: 3, 2.5: 9, 5: 8, 10.5: 4, 21: 5, 27: 6 }
    return map[porcentaje] ?? 5
  }

  const grupos = new Map<string, typeof facturasOffline>()
  for (const f of facturasOffline) {
    const clave = `${f.puntoVenta}|${f.caea}`
    if (!grupos.has(clave)) grupos.set(clave, [])
    grupos.get(clave)!.push(f)
  }

  const erroresTotal: string[] = []
  let informados = 0

  for (const [, facturas] of grupos) {
    const pv = facturas[0].puntoVenta
    const caea = facturas[0].caea as string
    const comprobantes = facturas.map((f) => {
      const ivaMap = new Map<number, { base: number; importe: number }>()
      for (const linea of f.lineas) {
        const id = ivaAfipId(Number(linea.porcentajeIva))
        const prev = ivaMap.get(id) ?? { base: 0, importe: 0 }
        prev.base += Number(linea.subtotal)
        prev.importe += Number(linea.iva)
        ivaMap.set(id, prev)
      }
      return {
        tipoCbte: f.tipoCbte,
        cbteDesde: f.numero,
        cbteHasta: f.numero,
        fecha: f.createdAt.toISOString().slice(0, 10).replace(/-/g, ""),
        docTipo: f.cliente?.cuit ? 80 : f.cliente?.dni ? 96 : 99,
        docNro: String(f.cliente?.cuit || f.cliente?.dni || "0").replace(/\D/g, "") || "0",
        impTotal: Number(f.total) + Number(f.totalPercepciones ?? 0),
        impNeto: Number(f.subtotal),
        impIVA: Number(f.iva),
        impTrib: Number(f.totalPercepciones ?? 0),
        impTotConc: Number(f.netoNoGravado ?? 0),
        impOpEx: Number(f.netoExento ?? 0),
        monId: f.monedaOrigen ?? "PES",
        monCotiz: f.tipoCambio ?? 1,
        concepto: f.concepto ?? 1,
        condicionIvaReceptor: mapCondicionIvaReceptor(
          f.cliente?.condicionIva ?? f.condicionIvaReceptor,
        ),
        iva: [...ivaMap.entries()].map(([Id, v]) => ({
          Id,
          BaseImp: Math.round(v.base * 100) / 100,
          Importe: Math.round(v.importe * 100) / 100,
        })),
        tributos: (f.tributos ?? []).map((t) => ({
          Id: t.codigoAfip,
          Desc: t.descripcion,
          BaseImp: Number(t.baseImponible),
          Alic: Number(t.alicuota ?? 0),
          Importe: Number(t.importe),
        })),
      }
    })

    // Informar uno a uno para marcar solo los OK
    for (let i = 0; i < facturas.length; i++) {
      const f = facturas[i]
      // Claim condicional: solo un proceso (cron o PUT) pasa de caea_emitida a caea_informando
      const claim = await prisma.factura.updateMany({
        where: { id: f.id, estado: "caea_emitida" },
        data: { estado: ESTADO_INFORMANDO },
      })
      if (claim.count === 0) continue

      const resultado = await caeaService.informarComprobantesCAEA(
        auth,
        empresa.cuit,
        pv,
        caea,
        [comprobantes[i]],
      )
      if (resultado.ok) {
        informados += 1
        // Marcar al instante: si el proceso muere o corre otra pasada, no se re-informa lo ya informado
        await prisma.factura.updateMany({
          where: { id: f.id, estado: ESTADO_INFORMANDO },
          data: { estado: "caea_informada" },
        })
      } else {
        erroresTotal.push(...resultado.errores)
        // Liberar el claim para que la próxima pasada lo reintente
        await prisma.factura.updateMany({
          where: { id: f.id, estado: ESTADO_INFORMANDO },
          data: { estado: "caea_emitida" },
        })
      }
    }
  }

  return {
    informados,
    errores: erroresTotal,
    ok: erroresTotal.length === 0,
  }
}

export async function syncCaeaEmpresa(empresaId: number): Promise<InformarCaeaResult> {
  const config = await getCaeaConfig(empresaId)
  if (!config.autoInformar) {
    return { informados: 0, errores: [], ok: true }
  }
  return informarComprobantesCaeaPendientes(empresaId)
}