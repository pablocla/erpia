/**
 * Agro Service — Módulo AGRO / ACOPIO (granos)
 *
 * Cubre:
 * - Gestión de granos (catálogo)
 * - Silos y depósitos con stock
 * - Pizarra de precios (carga manual / cron)
 * - Tickets de balanza (pesaje de camiones)
 * - Contratos de cereales (compra/venta)
 * - Liquidaciones a productores (retenciones simplificadas — ver AGRO-FASE0.md)
 * - Lotes / potreros
 *
 * Agro Fase 0:
 * - Toda lectura/escritura filtra por empresa (whereEmpresa) y valida que los IDs
 *   referenciados (grano, silo, contrato, proveedor, cliente) sean de la empresa → 404.
 * - Ticket de balanza: stock de silo, capacidad y toneladas del contrato se validan y
 *   actualizan en UNA $transaction con updates condicionales (sin sobre-entrega, sin
 *   stock negativo, sin superar capacidad aun con requests concurrentes).
 * - Numeración atómica por empresa (lib/numeracion/secuencia-empresa.ts).
 */

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { whereEmpresa } from "@/lib/auth/empresa-guard"
import { siguienteNumeroEmpresa } from "@/lib/numeracion/secuencia-empresa"

// ─── ERRORES ────────────────────────────────────────────────────────────────

export class AgroError extends Error {
  constructor(message: string, public readonly status: 400 | 404 | 409) {
    super(message)
    this.name = "AgroError"
  }
}

const noEncontrado = (que: string) => new AgroError(`${que} no encontrado`, 404)

/** Tolerancia para comparaciones de toneladas en Float */
const EPS = 1e-6

// ─── TIPOS ──────────────────────────────────────────────────────────────────

export interface CreateTicketDto {
  tipo: "entrada" | "salida"
  granoId: number
  proveedorId?: number
  siloId?: number
  patente?: string
  conductor?: string
  pesoBruto: number
  tara: number
  humedad?: number
  impureza?: number
  proteina?: number
  contratoId?: number
  observaciones?: string
  cartaPorteNumero?: string
}

export interface CreateContratoDto {
  tipo: "compra" | "venta"
  granoId: number
  proveedorId?: number
  clienteId?: number
  campana: string
  toneladasPactadas: number
  precioPacto?: number
  moneda?: "ARS" | "USD"
  fechaEntrega?: string
  observaciones?: string
}

export interface CreateLiquidacionDto {
  contratoId: number
  proveedorId: number
  campana: string
  toneladasLiquidadas: number
  precioUnitario: number
  descuentoCalidad?: number
  observaciones?: string
}

export interface PrecioExternoDto {
  granoId: number
  posicion: string
  precio: number
  moneda: "ARS" | "USD"
  fuente: "BCR" | "MATBA-ROFEX" | "CME" | "manual"
  variacion?: number
  fechaData?: Date
}

export interface CreateSiloDto {
  nombre: string
  capacidadTn: number
  stockActualTn?: number
  granoId?: number
}

export interface CreateLoteDto {
  nombre: string
  superficieHa: number
  geoJson?: object
  lat?: number
  lon?: number
  cultivoActual?: string
  campana?: string
  renspaProductor?: string
  proveedorId?: number
}

type Tx = Prisma.TransactionClient

// ─── NUMERACIÓN ─────────────────────────────────────────────────────────────

/**
 * AgroContrato.numero y AgroLiquidacion.numero son @unique GLOBAL en el schema
 * (prisma/schema.prisma). Mientras no se aplique la migración propuesta en
 * prisma/proposals/agro-fase0-unique-numero, el número incluye "E{empresaId}" para
 * que dos empresas no colisionen (antes: CTR-2026-0001 en ambas → P2002).
 */
export function formatearNumeroAgro(prefijo: "CTR" | "LIQ", anio: number, empresaId: number, seq: number) {
  return `${prefijo}-${anio}-E${empresaId}-${String(seq).padStart(4, "0")}`
}

/** Extrae el correlativo de "CTR-2026-0007" (legacy) o "CTR-2026-E3-0007". */
export function parsearSecuenciaAgro(numero: string | null | undefined, prefijo: "CTR" | "LIQ", anio: number): number {
  if (!numero) return 0
  const m = new RegExp(`^${prefijo}-${anio}-(?:E\\d+-)?(\\d+)$`).exec(numero)
  return m ? Number(m[1]) : 0
}

async function siguienteNumeroTicket(tx: Tx, empresaId: number): Promise<string> {
  const seq = await siguienteNumeroEmpresa(tx, {
    empresaId,
    clave: "seq:agro_ticket",
    descripcion: "Correlativo tickets de balanza",
    maxActual: async () => {
      const ultimo = await tx.agroTicketBalanza.findFirst({
        where: whereEmpresa(empresaId),
        orderBy: { numero: "desc" },
        select: { numero: true },
      })
      return Number(ultimo?.numero ?? "0") || 0
    },
  })
  return String(seq).padStart(6, "0")
}

async function siguienteNumeroDoc(tx: Tx, empresaId: number, prefijo: "CTR" | "LIQ"): Promise<string> {
  const anio = new Date().getFullYear()
  const seq = await siguienteNumeroEmpresa(tx, {
    empresaId,
    clave: `seq:agro_${prefijo === "CTR" ? "contrato" : "liquidacion"}:${anio}`,
    descripcion: `Correlativo ${prefijo} ${anio}`,
    maxActual: async () => {
      const where = whereEmpresa(empresaId, { numero: { startsWith: `${prefijo}-${anio}-` } })
      const rows: Array<{ numero: string }> = prefijo === "CTR"
        ? await tx.agroContrato.findMany({ where, select: { numero: true } })
        : await tx.agroLiquidacion.findMany({ where, select: { numero: true } })
      return (rows ?? []).reduce((max, r) => Math.max(max, parsearSecuenciaAgro(r.numero, prefijo, anio)), 0)
    },
  })
  return formatearNumeroAgro(prefijo, anio, empresaId, seq)
}

// ─── VALIDACIONES DE PERTENENCIA ────────────────────────────────────────────

async function exigirGrano(tx: Tx, empresaId: number, granoId: number) {
  const grano = await tx.agroGrano.findFirst({ where: whereEmpresa(empresaId, { id: granoId, activo: true }) })
  if (!grano) throw noEncontrado("Grano")
  return grano
}

async function exigirProveedor(tx: Tx, empresaId: number, proveedorId: number) {
  const proveedor = await tx.proveedor.findFirst({ where: whereEmpresa(empresaId, { id: proveedorId }), select: { id: true } })
  if (!proveedor) throw noEncontrado("Proveedor")
  return proveedor
}

async function exigirCliente(tx: Tx, empresaId: number, clienteId: number) {
  const cliente = await tx.cliente.findFirst({ where: whereEmpresa(empresaId, { id: clienteId }), select: { id: true } })
  if (!cliente) throw noEncontrado("Cliente")
  return cliente
}

// ─── SERVICE ────────────────────────────────────────────────────────────────

export const agroService = {

  // ── Granos ────────────────────────────────────────────────────────────────

  async listarGranos(empresaId: number) {
    return prisma.agroGrano.findMany({
      where: whereEmpresa(empresaId, { activo: true }),
      orderBy: { nombre: "asc" },
    })
  },

  async crearGrano(empresaId: number, data: { codigo: string; nombre: string; unidad?: string; iva?: number }) {
    const existe = await prisma.agroGrano.findFirst({ where: whereEmpresa(empresaId, { codigo: data.codigo }), select: { id: true } })
    if (existe) throw new AgroError(`Ya existe un grano con código ${data.codigo}`, 409)
    return prisma.agroGrano.create({
      data: {
        ...data,
        empresaId,
        unidad: data.unidad ?? "tn",
        iva: data.iva ?? 10.5,
      },
    })
  },

  // ── Silos ────────────────────────────────────────────────────────────────

  async listarSilos(empresaId: number) {
    return prisma.agroSilo.findMany({
      where: whereEmpresa(empresaId, { activo: true }),
      include: { grano: true },
      orderBy: { nombre: "asc" },
    })
  },

  async crearSilo(empresaId: number, dto: CreateSiloDto) {
    const stock = dto.stockActualTn ?? 0
    if (stock > dto.capacidadTn + EPS) throw new AgroError("El stock inicial supera la capacidad del silo", 409)
    return prisma.$transaction(async (tx) => {
      if (dto.granoId) await exigirGrano(tx, empresaId, dto.granoId)
      const existe = await tx.agroSilo.findFirst({ where: whereEmpresa(empresaId, { nombre: dto.nombre }), select: { id: true } })
      if (existe) throw new AgroError(`Ya existe un silo llamado ${dto.nombre}`, 409)
      return tx.agroSilo.create({
        data: {
          empresaId,
          nombre: dto.nombre,
          capacidadTn: dto.capacidadTn,
          stockActualTn: stock,
          granoId: dto.granoId ?? null,
        },
        include: { grano: true },
      })
    })
  },

  async stockPorGrano(empresaId: number) {
    const silos = await prisma.agroSilo.findMany({
      where: whereEmpresa(empresaId, { activo: true }),
      include: { grano: true },
    })
    const mapa: Record<string, { nombre: string; totalTn: number; capacidadTn: number }> = {}
    for (const s of silos) {
      const key = s.grano?.nombre ?? "Sin clasificar"
      if (!mapa[key]) mapa[key] = { nombre: key, totalTn: 0, capacidadTn: 0 }
      mapa[key].totalTn += s.stockActualTn
      mapa[key].capacidadTn += s.capacidadTn
    }
    return Object.values(mapa)
  },

  // ── Pizarra de Precios ────────────────────────────────────────────────────

  /** Última pizarra por grano (para el widget del dashboard) */
  async pizarraActual(empresaId: number) {
    const granos = await prisma.agroGrano.findMany({ where: whereEmpresa(empresaId, { activo: true }) })
    const result = await Promise.all(
      granos.map(async (g) => {
        const ultimo = await prisma.agroPrecioPizarra.findFirst({
          where: whereEmpresa(empresaId, { granoId: g.id }),
          orderBy: { fechaData: "desc" },
        })
        return {
          granoId: g.id,
          nombre: g.nombre,
          codigo: g.codigo,
          precio: ultimo?.precio ?? null,
          moneda: ultimo?.moneda ?? "ARS",
          fuente: ultimo?.fuente ?? null,
          variacion: ultimo?.variacion ?? null,
          fechaData: ultimo?.fechaData ?? null,
        }
      })
    )
    return result
  },

  /** Guardar precio pizarra (llamado por cron o manualmente) */
  async guardarPrecio(empresaId: number, dto: PrecioExternoDto) {
    await exigirGrano(prisma, empresaId, dto.granoId)
    return prisma.agroPrecioPizarra.create({
      data: {
        empresaId,
        granoId: dto.granoId,
        posicion: dto.posicion,
        precio: dto.precio,
        moneda: dto.moneda,
        fuente: dto.fuente,
        variacion: dto.variacion ?? null,
        fechaData: dto.fechaData ?? new Date(),
      },
    })
  },

  /** Historial de precios de un grano (para gráfico) */
  async historialPrecios(empresaId: number, granoId: number, dias = 30) {
    const desde = new Date()
    desde.setDate(desde.getDate() - dias)
    return prisma.agroPrecioPizarra.findMany({
      where: whereEmpresa(empresaId, { granoId, fechaData: { gte: desde } }),
      orderBy: { fechaData: "asc" },
    })
  },

  // ── Tickets de Balanza ───────────────────────────────────────────────────

  async listarTickets(empresaId: number, params: { page?: number; limit?: number; granoId?: number; tipo?: string; desde?: string; hasta?: string }) {
    const page = params.page ?? 1
    const limit = params.limit ?? 50
    const skip = (page - 1) * limit
    const extra: Record<string, unknown> = {}
    if (params.granoId) extra.granoId = params.granoId
    if (params.tipo) extra.tipo = params.tipo
    if (params.desde || params.hasta) {
      const fecha: Record<string, Date> = {}
      if (params.desde) fecha.gte = new Date(params.desde)
      if (params.hasta) fecha.lte = new Date(params.hasta)
      extra.fecha = fecha
    }
    const where = whereEmpresa(empresaId, extra)
    const [tickets, total] = await Promise.all([
      prisma.agroTicketBalanza.findMany({
        where,
        include: { grano: true, proveedor: true, silo: true },
        orderBy: { fecha: "desc" },
        skip,
        take: limit,
      }),
      prisma.agroTicketBalanza.count({ where }),
    ])
    return { tickets, total, page, pages: Math.ceil(total / limit) }
  },

  /**
   * Crea un ticket de balanza. Todo en una sola $transaction:
   *  1. Valida grano / proveedor / silo / contrato de la empresa (404 si no).
   *  2. Silo: salida exige stock suficiente; entrada no puede superar la capacidad.
   *     Se aplica con updateMany condicional → atómico frente a concurrencia.
   *  3. Contrato: compra↔entrada, venta↔salida; no se puede entregar más de lo pactado
   *     (updateMany condicional) y se actualiza el estado (parcial / cerrado).
   *  4. Número correlativo atómico por empresa y alta del ticket.
   * Cualquier error revierte todo (stock, contrato, numeración).
   */
  async crearTicket(empresaId: number, dto: CreateTicketDto) {
    const pesoNeto = dto.pesoBruto - dto.tara
    if (!(pesoNeto > 0)) throw new AgroError("El peso bruto debe ser mayor que la tara", 400)
    const netoTn = pesoNeto / 1000

    // Factor de calidad por humedad e impureza (simplificado)
    let factorCalidad = 1.0
    if (dto.humedad && dto.humedad > 13.5) {
      factorCalidad -= (dto.humedad - 13.5) * 0.01
    }
    if (dto.impureza && dto.impureza > 2) {
      factorCalidad -= (dto.impureza - 2) * 0.01
    }
    factorCalidad = Math.max(0.8, factorCalidad)

    return prisma.$transaction(async (tx) => {
      await exigirGrano(tx, empresaId, dto.granoId)
      if (dto.proveedorId) await exigirProveedor(tx, empresaId, dto.proveedorId)

      // ── Silo: stock y capacidad
      if (dto.tipo === "salida" && !dto.siloId) {
        throw new AgroError("Una salida debe indicar el silo de origen para descontar stock", 400)
      }
      if (dto.siloId) {
        const silo = await tx.agroSilo.findFirst({ where: whereEmpresa(empresaId, { id: dto.siloId, activo: true }) })
        if (!silo) throw noEncontrado("Silo")
        if (silo.granoId != null && silo.granoId !== dto.granoId) {
          throw new AgroError(`El silo ${silo.nombre} contiene otro grano`, 409)
        }
        if (dto.tipo === "salida") {
          const res = await tx.agroSilo.updateMany({
            where: whereEmpresa(empresaId, { id: silo.id, stockActualTn: { gte: netoTn - EPS } }),
            data: { stockActualTn: { decrement: netoTn } },
          })
          if (res.count === 0) {
            throw new AgroError(`Stock insuficiente en silo ${silo.nombre}: se pidieron ${netoTn} tn`, 409)
          }
        } else {
          const res = await tx.agroSilo.updateMany({
            where: whereEmpresa(empresaId, { id: silo.id, stockActualTn: { lte: silo.capacidadTn - netoTn + EPS } }),
            data: {
              stockActualTn: { increment: netoTn },
              ...(silo.granoId == null ? { granoId: dto.granoId } : {}),
            },
          })
          if (res.count === 0) {
            throw new AgroError(`La entrada de ${netoTn} tn supera la capacidad del silo ${silo.nombre} (${silo.capacidadTn} tn)`, 409)
          }
        }
      }

      // ── Contrato: tipo, grano y tope de toneladas
      if (dto.contratoId) {
        const contrato = await tx.agroContrato.findFirst({ where: whereEmpresa(empresaId, { id: dto.contratoId }) })
        if (!contrato) throw noEncontrado("Contrato")
        if (contrato.estado !== "abierto" && contrato.estado !== "parcial") {
          throw new AgroError(`El contrato ${contrato.numero} está ${contrato.estado}`, 409)
        }
        if (contrato.granoId !== dto.granoId) {
          throw new AgroError(`El contrato ${contrato.numero} es de otro grano`, 409)
        }
        const tipoEsperado = contrato.tipo === "compra" ? "entrada" : "salida"
        if (dto.tipo !== tipoEsperado) {
          throw new AgroError(`Un contrato de ${contrato.tipo} sólo admite tickets de ${tipoEsperado}`, 409)
        }
        if (dto.proveedorId && contrato.proveedorId && contrato.proveedorId !== dto.proveedorId) {
          throw new AgroError(`El proveedor no coincide con el del contrato ${contrato.numero}`, 409)
        }
        const res = await tx.agroContrato.updateMany({
          where: whereEmpresa(empresaId, {
            id: contrato.id,
            toneladasEntregadas: { lte: contrato.toneladasPactadas - netoTn + EPS },
          }),
          data: { toneladasEntregadas: { increment: netoTn } },
        })
        if (res.count === 0) {
          throw new AgroError(
            `La entrega de ${netoTn} tn supera lo pactado en el contrato ${contrato.numero} (${contrato.toneladasPactadas} tn)`,
            409,
          )
        }
        const actualizado = await tx.agroContrato.findFirst({
          where: whereEmpresa(empresaId, { id: contrato.id }),
          select: { toneladasEntregadas: true, toneladasPactadas: true },
        })
        if (actualizado) {
          const estado = actualizado.toneladasEntregadas >= actualizado.toneladasPactadas - EPS ? "cerrado" : "parcial"
          await tx.agroContrato.updateMany({ where: whereEmpresa(empresaId, { id: contrato.id }), data: { estado } })
        }
      }

      const numero = await siguienteNumeroTicket(tx, empresaId)

      return tx.agroTicketBalanza.create({
        data: {
          empresaId,
          numero,
          tipo: dto.tipo,
          granoId: dto.granoId,
          proveedorId: dto.proveedorId ?? null,
          siloId: dto.siloId ?? null,
          patente: dto.patente ?? null,
          conductor: dto.conductor ?? null,
          pesoBruto: dto.pesoBruto,
          tara: dto.tara,
          pesoNeto,
          humedad: dto.humedad ?? null,
          impureza: dto.impureza ?? null,
          proteina: dto.proteina ?? null,
          factorCalidad,
          contratoId: dto.contratoId ?? null,
          cartaPorteNumero: dto.cartaPorteNumero ?? null,
          observaciones: dto.observaciones ?? null,
          estado: "confirmado",
        },
        include: { grano: true, proveedor: true, silo: true },
      })
    })
  },

  // ── Contratos ────────────────────────────────────────────────────────────

  async listarContratos(empresaId: number, params: { tipo?: string; estado?: string | string[]; campana?: string; page?: number; limit?: number }) {
    const page = params.page ?? 1
    const limit = params.limit ?? 50
    const skip = (page - 1) * limit
    const extra: Record<string, unknown> = {}
    if (params.tipo) extra.tipo = params.tipo
    if (params.estado) extra.estado = Array.isArray(params.estado) ? { in: params.estado } : params.estado
    if (params.campana) extra.campana = params.campana
    const where = whereEmpresa(empresaId, extra)
    const [contratos, total] = await Promise.all([
      prisma.agroContrato.findMany({
        where,
        include: { grano: true, proveedor: true, cliente: true },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.agroContrato.count({ where }),
    ])
    return { contratos, total, page, pages: Math.ceil(total / limit) }
  },

  async crearContrato(empresaId: number, dto: CreateContratoDto) {
    return prisma.$transaction(async (tx) => {
      await exigirGrano(tx, empresaId, dto.granoId)
      if (dto.proveedorId) await exigirProveedor(tx, empresaId, dto.proveedorId)
      if (dto.clienteId) await exigirCliente(tx, empresaId, dto.clienteId)

      const numero = await siguienteNumeroDoc(tx, empresaId, "CTR")

      return tx.agroContrato.create({
        data: {
          empresaId,
          numero,
          tipo: dto.tipo,
          granoId: dto.granoId,
          proveedorId: dto.proveedorId ?? null,
          clienteId: dto.clienteId ?? null,
          campana: dto.campana,
          toneladasPactadas: dto.toneladasPactadas,
          precioPacto: dto.precioPacto ?? null,
          moneda: dto.moneda ?? "ARS",
          fechaEntrega: dto.fechaEntrega ? new Date(dto.fechaEntrega) : null,
          observaciones: dto.observaciones ?? null,
        },
        include: { grano: true, proveedor: true, cliente: true },
      })
    })
  },

  // ── Liquidaciones ────────────────────────────────────────────────────────

  /**
   * Calcula liquidación al productor con retenciones AFIP Res. 2300/07
   * Escala simplificada (actualizar según RG vigentes):
   *   - Hasta $100.000: 0%
   *   - $100.001 - $500.000: 10%
   *   - +$500.001: 15%
   */
  calcularRetenciones(importeBruto: number): { retencionGanancias: number; percepcionIva: number } {
    let retencionGanancias = 0
    if (importeBruto > 500000) {
      retencionGanancias = importeBruto * 0.15
    } else if (importeBruto > 100000) {
      retencionGanancias = importeBruto * 0.10
    }
    // Percepción IVA: 1% sobre compra a responsable inscripto (simplificado)
    const percepcionIva = importeBruto * 0.01
    return { retencionGanancias, percepcionIva }
  },

  async crearLiquidacion(empresaId: number, dto: CreateLiquidacionDto) {
    const importeBruto = dto.toneladasLiquidadas * dto.precioUnitario
    const descuento = dto.descuentoCalidad ?? 0
    const { retencionGanancias, percepcionIva } = this.calcularRetenciones(importeBruto)
    const importeNeto = importeBruto - descuento - retencionGanancias - percepcionIva

    return prisma.$transaction(async (tx) => {
      // Lock de la fila del contrato (serializa liquidaciones concurrentes del mismo contrato)
      const lock = await tx.agroContrato.updateMany({
        where: whereEmpresa(empresaId, { id: dto.contratoId }),
        data: { updatedAt: new Date() },
      })
      if (lock.count === 0) throw noEncontrado("Contrato")
      const contrato = await tx.agroContrato.findFirst({ where: whereEmpresa(empresaId, { id: dto.contratoId }) })
      if (!contrato) throw noEncontrado("Contrato")
      if (contrato.tipo !== "compra") throw new AgroError("Sólo se liquidan contratos de compra a productor", 409)
      if (contrato.estado === "anulado") throw new AgroError(`El contrato ${contrato.numero} está anulado`, 409)

      await exigirProveedor(tx, empresaId, dto.proveedorId)
      if (contrato.proveedorId && contrato.proveedorId !== dto.proveedorId) {
        throw new AgroError(`El proveedor no coincide con el del contrato ${contrato.numero}`, 409)
      }

      const previas = await tx.agroLiquidacion.aggregate({
        where: whereEmpresa(empresaId, { contratoId: contrato.id, estado: { not: "anulada" } }),
        _sum: { toneladasLiquidadas: true },
      })
      const yaLiquidadas = previas?._sum?.toneladasLiquidadas ?? 0
      if (yaLiquidadas + dto.toneladasLiquidadas > contrato.toneladasPactadas + EPS) {
        throw new AgroError(
          `Se liquidarían ${yaLiquidadas + dto.toneladasLiquidadas} tn y el contrato ${contrato.numero} pacta ${contrato.toneladasPactadas} tn`,
          409,
        )
      }

      const numero = await siguienteNumeroDoc(tx, empresaId, "LIQ")

      return tx.agroLiquidacion.create({
        data: {
          empresaId,
          numero,
          contratoId: contrato.id,
          proveedorId: dto.proveedorId,
          campana: dto.campana,
          toneladasLiquidadas: dto.toneladasLiquidadas,
          precioUnitario: dto.precioUnitario,
          importeBruto,
          descuentoCalidad: descuento,
          retencionGanancias,
          percepcionIva,
          importeNeto,
          observaciones: dto.observaciones ?? null,
        },
        include: { proveedor: true, contrato: { include: { grano: true } } },
      })
    })
  },

  async listarLiquidaciones(empresaId: number, params: { estado?: string; page?: number; limit?: number }) {
    const page = params.page ?? 1
    const limit = params.limit ?? 50
    const skip = (page - 1) * limit
    const where = whereEmpresa(empresaId, params.estado ? { estado: params.estado } : {})
    const [liquidaciones, total] = await Promise.all([
      prisma.agroLiquidacion.findMany({
        where,
        include: { proveedor: true, contrato: { include: { grano: true } } },
        orderBy: { fechaEmision: "desc" },
        skip,
        take: limit,
      }),
      prisma.agroLiquidacion.count({ where }),
    ])
    return { liquidaciones, total, page, pages: Math.ceil(total / limit) }
  },

  // ── Lotes ────────────────────────────────────────────────────────────────

  async listarLotes(empresaId: number) {
    return prisma.agroLote.findMany({
      where: whereEmpresa(empresaId, { activo: true }),
      include: { proveedor: true },
      orderBy: { nombre: "asc" },
    })
  },

  async crearLote(empresaId: number, data: CreateLoteDto) {
    if (data.proveedorId) await exigirProveedor(prisma, empresaId, data.proveedorId)
    return prisma.agroLote.create({
      data: {
        empresaId,
        nombre: data.nombre,
        superficieHa: data.superficieHa,
        geoJson: data.geoJson ? (data.geoJson as Prisma.InputJsonValue) : undefined,
        lat: data.lat ?? null,
        lon: data.lon ?? null,
        cultivoActual: data.cultivoActual ?? null,
        campana: data.campana ?? null,
        renspaProductor: data.renspaProductor ?? null,
        proveedorId: data.proveedorId ?? null,
      },
    })
  },

  // ── Portal productor ─────────────────────────────────────────────────────

  async resumenProductor(empresaId: number, proveedorId: number) {
    const proveedor = await prisma.proveedor.findFirst({
      where: whereEmpresa(empresaId, { id: proveedorId }),
      select: { id: true, nombre: true, cuit: true },
    })
    if (!proveedor) throw noEncontrado("Proveedor")

    const [contratos, liquidaciones, tickets] = await Promise.all([
      prisma.agroContrato.findMany({
        where: whereEmpresa(empresaId, { proveedorId }),
        include: { grano: true },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.agroLiquidacion.findMany({
        where: whereEmpresa(empresaId, { proveedorId }),
        orderBy: { fechaEmision: "desc" },
        take: 50,
      }),
      prisma.agroTicketBalanza.findMany({
        where: whereEmpresa(empresaId, { proveedorId }),
        include: { grano: true },
        orderBy: { fecha: "desc" },
        take: 50,
      }),
    ])

    const activos = contratos.filter((c) => c.estado === "abierto" || c.estado === "parcial")
    const pendientes = liquidaciones.filter((l) => l.estado === "pendiente")
    const entregadasTn = contratos.filter((c) => c.tipo === "compra").reduce((s, c) => s + c.toneladasEntregadas, 0)
    const liquidadasTn = liquidaciones.filter((l) => l.estado !== "anulada").reduce((s, l) => s + l.toneladasLiquidadas, 0)

    return {
      proveedor,
      resumen: {
        saldoTn: entregadasTn - liquidadasTn,
        contratosActivos: activos.length,
        liquidacionesPendientes: pendientes.length,
        montoPendiente: pendientes.reduce((s, l) => s + l.importeNeto, 0),
      },
      contratos,
      liquidaciones,
      tickets,
    }
  },

  // ── Dashboard AGRO ──────────────────────────────────────────────────────

  async resumenDashboard(empresaId: number) {
    const hoy = new Date()
    const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
    const finHoy = new Date(inicioHoy.getTime() + 86400000)

    const [
      stockPorGrano,
      camionesHoy,
      liquidacionesPendientes,
      contratosPendientes,
      pizarra,
    ] = await Promise.all([
      this.stockPorGrano(empresaId),
      prisma.agroTicketBalanza.count({ where: whereEmpresa(empresaId, { fecha: { gte: inicioHoy, lt: finHoy } }) }),
      prisma.agroLiquidacion.count({ where: whereEmpresa(empresaId, { estado: "pendiente" }) }),
      prisma.agroContrato.count({ where: whereEmpresa(empresaId, { estado: { in: ["abierto", "parcial"] } }) }),
      this.pizarraActual(empresaId),
    ])

    // Tn ingresadas hoy
    const tnHoy = await prisma.agroTicketBalanza.aggregate({
      where: whereEmpresa(empresaId, { tipo: "entrada", fecha: { gte: inicioHoy, lt: finHoy }, estado: "confirmado" }),
      _sum: { pesoNeto: true },
    })

    return {
      stockPorGrano,
      camionesHoy,
      tnIngresadasHoy: (tnHoy._sum.pesoNeto ?? 0) / 1000, // kg → tn
      liquidacionesPendientes,
      contratosPendientes,
      pizarra,
    }
  },
}
