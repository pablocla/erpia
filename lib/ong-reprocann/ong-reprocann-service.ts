/**
 * ONG REPROCANN Service — Gestión integral multi-tenant para Asociaciones Civiles y ONGs REPROCANN.
 *
 * Conglomera en un solo dominio:
 * - Socios (Cliente + Membresia) + Legajo legal REPROCANN (NicheMovimiento `socio_legal`)
 * - Dispensas / entregas a socios con control de vencimiento REPROCANN y cupo mensual en gramos
 * - Cultivo e insumos (AgroCannabisPerfil, AgroCannabisCiclo, AgroCannabisInsumo)
 * - Compras y Ventas/Aportes del mes
 * - Mensajes rápidos de WhatsApp (wa.me) por socio
 */

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { buildWaMeUrl, formatCurrencyArs } from "@/lib/comercial/whatsapp-copy"

export const ONG_REPROCANN_SKU = "niche.ong_reprocann"
export const CAT_SOCIO_LEGAL = "socio_legal"
export const CAT_DISPENSA = "dispensa"

export type ReprocannEstado = "vigente" | "por_vencer" | "vencido" | "sin_reprocann"

export interface SocioLegalMeta {
  nroSocio?: string | null
  reprocannCodigo?: string | null
  reprocannVencimiento?: string | null // YYYY-MM-DD
  cupoMensualGr?: number | null
  medicoTratante?: string | null
  vinculacionOng?: "vinculado" | "pendiente" | "rechazado" | null
  dniVerificado?: boolean
  consentimientoFirmado?: boolean
  actaIngresoFirmada?: boolean
  observacionesLegales?: string | null
}

export interface UpsertLegajoSocioInput {
  clienteId: number
  nroSocio?: string | null
  reprocannCodigo?: string | null
  reprocannVencimiento?: string | null
  cupoMensualGr?: number | null
  medicoTratante?: string | null
  vinculacionOng?: "vinculado" | "pendiente" | "rechazado"
  dniVerificado?: boolean
  consentimientoFirmado?: boolean
  actaIngresoFirmada?: boolean
  observacionesLegales?: string | null
}

export interface RegistrarDispensaInput {
  clienteId: number
  gramos: number
  cepa: string
  lote?: string | null
  aporteArs?: number
  medioPago?: string | null
  notas?: string | null
}

export class OngReprocannError extends Error {
  status: number
  codigo: string
  constructor(message: string, status: number, codigo: string) {
    super(message)
    this.status = status
    this.codigo = codigo
  }
}

export function evaluarEstadoLegalSocio(
  meta: SocioLegalMeta | null | undefined,
  hoy: Date = new Date(),
): {
  reprocannEstado: ReprocannEstado
  diasRestantes: number | null
  completitudLegalPct: number
  faltantesLegales: string[]
} {
  const m = meta ?? {}
  const faltantes: string[] = []
  let checksOk = 0
  const totalChecks = 4

  if (m.dniVerificado) checksOk++
  else faltantes.push("DNI")

  if (m.consentimientoFirmado) checksOk++
  else faltantes.push("Consentimiento")

  if (m.actaIngresoFirmada) checksOk++
  else faltantes.push("Acta de ingreso")

  let reprocannEstado: ReprocannEstado = "sin_reprocann"
  let diasRestantes: number | null = null

  if (m.reprocannCodigo?.trim() && m.reprocannVencimiento) {
    const venc = new Date(m.reprocannVencimiento)
    if (!Number.isNaN(venc.getTime())) {
      const diffMs = venc.getTime() - hoy.getTime()
      diasRestantes = Math.ceil(diffMs / 86_400_000)
      if (diasRestantes < 0) {
        reprocannEstado = "vencido"
        faltantes.push("REPROCANN vencido")
      } else if (diasRestantes <= 30) {
        reprocannEstado = "por_vencer"
        checksOk++
      } else {
        reprocannEstado = "vigente"
        checksOk++
      }
    } else {
      faltantes.push("Vencimiento REPROCANN")
    }
  } else if (m.reprocannCodigo?.trim()) {
    reprocannEstado = "vigente"
    checksOk++
  } else {
    faltantes.push("REPROCANN")
  }

  return {
    reprocannEstado,
    diasRestantes,
    completitudLegalPct: Math.round((checksOk / totalChecks) * 100),
    faltantesLegales: faltantes,
  }
}

export function buildSocioQuickMessages(opts: {
  nombre: string
  telefono?: string | null
  clubNombre?: string | null
  reprocannVencimiento?: string | null
  cupoDisponibleGr?: number | null
  montoCuota?: number | null
}): {
  cuota: string | null
  reprocann: string | null
  dispensa: string | null
  general: string | null
} {
  const club = opts.clubNombre?.trim() || "el Club"
  const nombre = opts.nombre.trim() || "socio/a"
  const cuotaTxt = opts.montoCuota
    ? `Hola ${nombre}, te escribimos de ${club} por el aporte mensual (${formatCurrencyArs(opts.montoCuota)}). Avisanos cuando puedas regularizarlo.`
    : `Hola ${nombre}, te escribimos de ${club} para recordarte la cuota social del mes. ¡Gracias!`

  const vencTxt = opts.reprocannVencimiento
    ? ` (vence el ${new Date(opts.reprocannVencimiento).toLocaleDateString("es-AR")})`
    : ""
  const reprocannTxt = `Hola ${nombre}, te escribimos de ${club}: necesitamos actualizar tu documentación REPROCANN${vencTxt} para mantener tu legajo activo.`

  const cupoTxt =
    typeof opts.cupoDisponibleGr === "number" && opts.cupoDisponibleGr > 0
      ? ` Tenés ${opts.cupoDisponibleGr}g disponibles de tu cupo mensual.`
      : ""
  const dispensaTxt = `Hola ${nombre}, desde ${club} te avisamos que ya está disponible la nueva cosecha/dispensa.${cupoTxt} Escribinos para coordinar retiro.`

  const generalTxt = `Hola ${nombre}, te escribimos desde ${club}.`

  return {
    cuota: buildWaMeUrl(opts.telefono, cuotaTxt),
    reprocann: buildWaMeUrl(opts.telefono, reprocannTxt),
    dispensa: buildWaMeUrl(opts.telefono, dispensaTxt),
    general: buildWaMeUrl(opts.telefono, generalTxt),
  }
}

function periodoActual(d: Date = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

export class OngReprocannService {
  async getResumenConsolidado(empresaId: number) {
    const ahora = new Date()
    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1)
    const periodo = periodoActual(ahora)

    const [
      clientes,
      membresias,
      movimientosLegales,
      dispensasMes,
      perfilOng,
      ciclosActivos,
      insumos,
      comprasMes,
      facturasMes,
    ] = await Promise.all([
      prisma.cliente.findMany({
        where: { empresaId },
        orderBy: { nombre: "asc" },
        take: 300,
        select: {
          id: true,
          nombre: true,
          dni: true,
          cuit: true,
          telefono: true,
          email: true,
          direccion: true,
        },
      }),
      prisma.membresia.findMany({
        where: { plan: { empresaId } },
        orderBy: { fechaFin: "desc" },
        include: {
          plan: { select: { id: true, nombre: true, precio: true } },
        },
      }),
      prisma.nicheMovimiento.findMany({
        where: {
          empresaId,
          appSku: ONG_REPROCANN_SKU,
          categoria: CAT_SOCIO_LEGAL,
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.nicheMovimiento.findMany({
        where: {
          empresaId,
          appSku: ONG_REPROCANN_SKU,
          categoria: CAT_DISPENSA,
          periodo,
        },
        orderBy: { createdAt: "desc" },
        include: {
          cliente: { select: { id: true, nombre: true, telefono: true } },
        },
      }),
      prisma.agroCannabisPerfil.findUnique({ where: { empresaId } }),
      prisma.agroCannabisCiclo.findMany({
        where: { empresaId, etapa: { not: "FINALIZADO" } },
        include: {
          sala: { select: { id: true, nombre: true } },
          genetica: { select: { id: true, nombre: true, tipo: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.agroCannabisInsumo.findMany({
        where: { empresaId },
        orderBy: { nombre: "asc" },
        take: 100,
      }),
      prisma.compra.findMany({
        where: { empresaId, fecha: { gte: inicioMes } },
        orderBy: { fecha: "desc" },
        take: 30,
        select: {
          id: true,
          numero: true,
          fecha: true,
          total: true,
          observaciones: true,
          proveedor: { select: { nombre: true } },
        },
      }),
      prisma.factura.findMany({
        where: {
          empresaId,
          createdAt: { gte: inicioMes },
          estado: { not: "anulada" },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: {
          id: true,
          tipo: true,
          numero: true,
          total: true,
          estado: true,
          createdAt: true,
          cliente: { select: { nombre: true } },
        },
      }),
    ])

    const membresiaByCliente = new Map<number, (typeof membresias)[number]>()
    for (const m of membresias) {
      if (!membresiaByCliente.has(m.clienteId)) {
        membresiaByCliente.set(m.clienteId, m)
      }
    }

    const legalByCliente = new Map<number, (typeof movimientosLegales)[number]>()
    for (const mov of movimientosLegales) {
      if (mov.clienteId && !legalByCliente.has(mov.clienteId)) {
        legalByCliente.set(mov.clienteId, mov)
      }
    }

    const gramosMesByCliente = new Map<number, number>()
    for (const d of dispensasMes) {
      if (!d.clienteId) continue
      const meta = (d.metadata ?? {}) as Record<string, unknown>
      const gr = Number(meta.gramos ?? 0)
      if (Number.isFinite(gr)) {
        gramosMesByCliente.set(d.clienteId, (gramosMesByCliente.get(d.clienteId) ?? 0) + gr)
      }
    }

    const clubNombre = perfilOng?.nombreOng ?? "ONG REPROCANN"

    const socios = clientes.map((c) => {
      const mem = membresiaByCliente.get(c.id)
      const legalMov = legalByCliente.get(c.id)
      const rawMeta = (legalMov?.metadata ?? {}) as SocioLegalMeta
      const legal: SocioLegalMeta = {
        nroSocio: rawMeta.nroSocio ?? null,
        reprocannCodigo: rawMeta.reprocannCodigo ?? null,
        reprocannVencimiento:
          rawMeta.reprocannVencimiento ??
          (legalMov?.venceEn ? legalMov.venceEn.toISOString().slice(0, 10) : null),
        cupoMensualGr:
          typeof rawMeta.cupoMensualGr === "number" ? rawMeta.cupoMensualGr : null,
        medicoTratante: rawMeta.medicoTratante ?? null,
        vinculacionOng: rawMeta.vinculacionOng ?? "pendiente",
        dniVerificado: Boolean(rawMeta.dniVerificado),
        consentimientoFirmado: Boolean(rawMeta.consentimientoFirmado),
        actaIngresoFirmada: Boolean(rawMeta.actaIngresoFirmada),
        observacionesLegales: rawMeta.observacionesLegales ?? null,
      }
      const evalLegal = evaluarEstadoLegalSocio(legal, ahora)
      const consumidoMesGr = Number((gramosMesByCliente.get(c.id) ?? 0).toFixed(2))
      const cupoMensualGr = legal.cupoMensualGr ?? 40
      const cupoDisponibleGr = Math.max(0, Number((cupoMensualGr - consumidoMesGr).toFixed(2)))

      return {
        clienteId: c.id,
        nombre: c.nombre,
        dni: c.dni,
        cuit: c.cuit,
        telefono: c.telefono,
        email: c.email,
        membresia: mem
          ? {
              id: mem.id,
              estado: mem.estado,
              fechaFin: mem.fechaFin.toISOString().slice(0, 10),
              planNombre: mem.plan.nombre,
              planPrecio: Number(mem.plan.precio),
            }
          : null,
        legal,
        ...evalLegal,
        consumidoMesGr,
        cupoMensualGr,
        cupoDisponibleGr,
        whatsapp: buildSocioQuickMessages({
          nombre: c.nombre,
          telefono: c.telefono,
          clubNombre,
          reprocannVencimiento: legal.reprocannVencimiento,
          cupoDisponibleGr,
          montoCuota: mem ? Number(mem.plan.precio) : null,
        }),
      }
    })

    const plantasActivas = ciclosActivos.reduce((s, c) => s + (c.plantasActuales ?? 0), 0)
    const insumosBajoStock = insumos.filter((i) => i.stockActual <= i.stockMinimo)
    const totalComprasMes = comprasMes.reduce((s, c) => s + Number(c.total), 0)
    const totalVentasMes = facturasMes.reduce((s, f) => s + Number(f.total), 0)
    const totalAportesDispensasMes = dispensasMes.reduce((s, d) => s + Number(d.monto), 0)
    const totalGramosDispensadosMes = dispensasMes.reduce((s, d) => {
      const meta = (d.metadata ?? {}) as Record<string, unknown>
      return s + Number(meta.gramos ?? 0)
    }, 0)

    return {
      periodo,
      kpis: {
        totalSocios: socios.length,
        sociosReprocannVigente: socios.filter((s) => s.reprocannEstado === "vigente").length,
        sociosReprocannAlerta: socios.filter(
          (s) => s.reprocannEstado === "por_vencer" || s.reprocannEstado === "vencido",
        ).length,
        plantasActivas,
        cupoPlantasOng: perfilOng?.cupoPlantas ?? null,
        ciclosActivos: ciclosActivos.length,
        insumosBajoStock: insumosBajoStock.length,
        totalComprasMes,
        totalVentasMes,
        totalAportesDispensasMes,
        totalGramosDispensadosMes: Number(totalGramosDispensadosMes.toFixed(2)),
      },
      perfilOng,
      socios,
      dispensasMes: dispensasMes.map((d) => {
        const meta = (d.metadata ?? {}) as Record<string, unknown>
        return {
          id: d.id,
          fecha: d.createdAt.toISOString(),
          clienteId: d.clienteId,
          socioNombre: d.cliente?.nombre ?? d.titulo,
          gramos: Number(meta.gramos ?? 0),
          cepa: String(meta.cepa ?? ""),
          lote: meta.lote ? String(meta.lote) : null,
          aporteArs: Number(d.monto),
          medioPago: meta.medioPago ? String(meta.medioPago) : null,
          notas: meta.notas ? String(meta.notas) : null,
        }
      }),
      ciclosActivos: ciclosActivos.map((c) => ({
        id: c.id,
        numero: c.numero,
        etapa: c.etapa,
        plantasActuales: c.plantasActuales,
        sala: c.sala.nombre,
        genetica: c.genetica.nombre,
        tipo: c.genetica.tipo,
      })),
      insumos: insumos.map((i) => ({
        id: i.id,
        codigo: i.codigo,
        nombre: i.nombre,
        categoria: i.categoria,
        unidad: i.unidad,
        stockActual: i.stockActual,
        stockMinimo: i.stockMinimo,
        costoUnitario: i.costoUnitario,
        bajoStock: i.stockActual <= i.stockMinimo,
      })),
      comprasMes: comprasMes.map((c) => ({
        id: c.id,
        numero: c.numero,
        fecha: c.fecha.toISOString(),
        proveedor: c.proveedor?.nombre ?? "Proveedor",
        total: Number(c.total),
        observaciones: c.observaciones,
      })),
      facturasMes: facturasMes.map((f) => ({
        id: f.id,
        tipo: f.tipo,
        numero: f.numero,
        fecha: f.createdAt.toISOString(),
        cliente: f.cliente?.nombre ?? "Consumidor final",
        total: Number(f.total),
        estado: f.estado,
      })),
    }
  }

  async upsertLegajoSocio(empresaId: number, input: UpsertLegajoSocioInput) {
    const cliente = await prisma.cliente.findFirst({
      where: { id: input.clienteId, empresaId },
      select: { id: true, nombre: true },
    })
    if (!cliente) {
      throw new OngReprocannError("Socio no encontrado en esta empresa", 404, "CLIENTE_NO_ENCONTRADO")
    }

    const meta: SocioLegalMeta = {
      nroSocio: input.nroSocio?.trim() || null,
      reprocannCodigo: input.reprocannCodigo?.trim() || null,
      reprocannVencimiento: input.reprocannVencimiento?.trim() || null,
      cupoMensualGr:
        typeof input.cupoMensualGr === "number" && input.cupoMensualGr > 0
          ? input.cupoMensualGr
          : 40,
      medicoTratante: input.medicoTratante?.trim() || null,
      vinculacionOng: input.vinculacionOng ?? "pendiente",
      dniVerificado: Boolean(input.dniVerificado),
      consentimientoFirmado: Boolean(input.consentimientoFirmado),
      actaIngresoFirmada: Boolean(input.actaIngresoFirmada),
      observacionesLegales: input.observacionesLegales?.trim() || null,
    }

    const evaluacion = evaluarEstadoLegalSocio(meta)
    const venceEn =
      meta.reprocannVencimiento && !Number.isNaN(new Date(meta.reprocannVencimiento).getTime())
        ? new Date(meta.reprocannVencimiento)
        : null

    const existente = await prisma.nicheMovimiento.findFirst({
      where: {
        empresaId,
        appSku: ONG_REPROCANN_SKU,
        categoria: CAT_SOCIO_LEGAL,
        clienteId: cliente.id,
      },
      select: { id: true },
    })

    const data = {
      titulo: `Legajo REPROCANN — ${cliente.nombre}`,
      estado: evaluacion.reprocannEstado,
      venceEn,
      metadata: meta as unknown as Prisma.InputJsonValue,
    }

    const saved = existente
      ? await prisma.nicheMovimiento.update({
          where: { id: existente.id },
          data,
        })
      : await prisma.nicheMovimiento.create({
          data: {
            empresaId,
            appSku: ONG_REPROCANN_SKU,
            categoria: CAT_SOCIO_LEGAL,
            clienteId: cliente.id,
            monto: 0,
            ...data,
          },
        })

    return {
      id: saved.id,
      clienteId: cliente.id,
      legal: meta,
      ...evaluacion,
    }
  }

  async registrarDispensa(empresaId: number, input: RegistrarDispensaInput) {
    if (!Number.isFinite(input.gramos) || input.gramos <= 0) {
      throw new OngReprocannError("Los gramos deben ser mayores a cero", 400, "GRAMOS_INVALIDOS")
    }
    const cepa = input.cepa.trim()
    if (!cepa) {
      throw new OngReprocannError("Indicá la cepa o producto a entregar", 400, "CEPA_REQUERIDA")
    }

    const cliente = await prisma.cliente.findFirst({
      where: { id: input.clienteId, empresaId },
      select: { id: true, nombre: true },
    })
    if (!cliente) {
      throw new OngReprocannError("Socio no encontrado en esta empresa", 404, "CLIENTE_NO_ENCONTRADO")
    }

    const periodo = periodoActual()
    const [legajo, dispensasPrevias] = await Promise.all([
      prisma.nicheMovimiento.findFirst({
        where: {
          empresaId,
          appSku: ONG_REPROCANN_SKU,
          categoria: CAT_SOCIO_LEGAL,
          clienteId: cliente.id,
        },
      }),
      prisma.nicheMovimiento.findMany({
        where: {
          empresaId,
          appSku: ONG_REPROCANN_SKU,
          categoria: CAT_DISPENSA,
          clienteId: cliente.id,
          periodo,
        },
        select: { metadata: true },
      }),
    ])

    const metaLegal = (legajo?.metadata ?? {}) as SocioLegalMeta
    const evalLegal = evaluarEstadoLegalSocio(metaLegal)
    if (evalLegal.reprocannEstado === "vencido") {
      throw new OngReprocannError(
        "El REPROCANN del socio está vencido. Actualizá el legajo antes de registrar la dispensa.",
        409,
        "REPROCANN_VENCIDO",
      )
    }

    const cupoMensualGr =
      typeof metaLegal.cupoMensualGr === "number" && metaLegal.cupoMensualGr > 0
        ? metaLegal.cupoMensualGr
        : 40
    const consumido = dispensasPrevias.reduce((sum, d) => {
      const m = (d.metadata ?? {}) as Record<string, unknown>
      return sum + Number(m.gramos ?? 0)
    }, 0)

    if (consumido + input.gramos > cupoMensualGr + 0.001) {
      const restante = Math.max(0, Number((cupoMensualGr - consumido).toFixed(2)))
      throw new OngReprocannError(
        `Supera el cupo mensual del socio (${cupoMensualGr}g). Disponible este mes: ${restante}g.`,
        409,
        "CUPO_EXCEDIDO",
      )
    }

    const aporteArs =
      typeof input.aporteArs === "number" && input.aporteArs >= 0 ? input.aporteArs : 0

    const created = await prisma.nicheMovimiento.create({
      data: {
        empresaId,
        appSku: ONG_REPROCANN_SKU,
        categoria: CAT_DISPENSA,
        clienteId: cliente.id,
        titulo: `${cepa} · ${input.gramos}g`,
        monto: aporteArs,
        estado: "entregado",
        periodo,
        metadata: {
          gramos: input.gramos,
          cepa,
          lote: input.lote?.trim() || null,
          medioPago: input.medioPago?.trim() || "efectivo",
          notas: input.notas?.trim() || null,
        },
      },
    })

    return {
      id: created.id,
      clienteId: cliente.id,
      gramos: input.gramos,
      cepa,
      aporteArs,
      consumidoMesGr: Number((consumido + input.gramos).toFixed(2)),
      cupoDisponibleGr: Math.max(0, Number((cupoMensualGr - consumido - input.gramos).toFixed(2))),
    }
  }
}

export const ongReprocannService = new OngReprocannService()
