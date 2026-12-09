import { prisma } from "@/lib/prisma"
import { Prisma, type EstadoTrabajoOficio, type TipoOficio } from "@prisma/client"
import { asegurarCuentaCobrarOficio, liquidarCuentaCobrarOficio } from "@/lib/oficios/oficio-cuenta-cobrar"

export interface OpcionPresupuestoItem {
  nombre: string
  nivel: "basico" | "recomendado" | "premium"
  descripcion: string
  items: Array<{
    concepto: string
    cantidad: number
    unidad: string
    precioUnitario: number
    subtotal: number
  }>
  total: number
  plazoEstimadoDias: number
  garantiaMeses: number
}

export interface OpcionesPresupuestoStructure {
  moneda: "ARS" | "USD"
  validezDias: number
  porcentajeSena: number
  opciones: OpcionPresupuestoItem[]
}

export interface CreateTrabajoDTO {
  clienteId?: number
  tipoOficio: TipoOficio
  titulo: string
  descripcion?: string
  direccion?: string
  ubicacionGps?: string
  fechaPactada?: string | Date
  opcionesPresupuesto?: OpcionesPresupuestoStructure
  porcentajeSena?: number
  validezDias?: number
  proximoServiceMeses?: number
}

export interface UpdateTrabajoDTO {
  tipoOficio?: TipoOficio
  titulo?: string
  descripcion?: string
  direccion?: string
  ubicacionGps?: string
  fechaPactada?: string | Date
  estado?: EstadoTrabajoOficio
  opcionesPresupuesto?: OpcionesPresupuestoStructure
  opcionElegida?: string
  montoAcordado?: number
  porcentajeSena?: number
  fotosAntes?: string[]
  fotosDespues?: string[]
  calificacionEstrellas?: number
  resenaComentario?: string
  garantiaHasta?: string | Date
  proximoServiceMeses?: number
  fechaProximoService?: string | Date
}

export async function getTrabajos(
  empresaId: number,
  filtro?: { estado?: EstadoTrabajoOficio; q?: string },
) {
  const where: Prisma.OficioTrabajoWhereInput = {
    empresaId,
    ...(filtro?.estado ? { estado: filtro.estado } : {}),
    ...(filtro?.q
      ? {
          OR: [
            { titulo: { contains: filtro.q, mode: "insensitive" } },
            { direccion: { contains: filtro.q, mode: "insensitive" } },
            { cliente: { nombre: { contains: filtro.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  }

  return prisma.oficioTrabajo.findMany({
    where,
    include: {
      cliente: {
        select: { id: true, nombre: true, telefono: true, direccion: true, cuit: true },
      },
      asignaciones: {
        include: {
          operario: { select: { id: true, nombre: true, telefono: true, rol: true } },
        },
      },
      gastosMateriales: true,
      checklists: true,
    },
    orderBy: { createdAt: "desc" },
  })
}

export async function getTrabajoById(empresaId: number, id: string) {
  return prisma.oficioTrabajo.findFirst({
    where: { id, empresaId },
    include: {
      cliente: true,
      asignaciones: {
        include: {
          operario: true,
        },
      },
      gastosMateriales: true,
      checklists: true,
      contrato: true,
    },
  })
}

export async function getTrabajoByTokenPublico(tokenPublico: string) {
  return prisma.oficioTrabajo.findUnique({
    where: { tokenPublico },
    include: {
      empresa: {
        select: {
          id: true,
          nombre: true,
          razonSocial: true,
          telefono: true,
          cuit: true,
        },
      },
      cliente: {
        select: {
          id: true,
          nombre: true,
          telefono: true,
          direccion: true,
        },
      },
      contrato: true,
    },
  })
}

/** Cliente inexistente o de otra empresa al crear un trabajo. La ruta lo mapea a 404. */
export class OficioClienteNoEncontradoError extends Error {
  readonly status = 404
  constructor() {
    super("Cliente no encontrado")
    this.name = "OficioClienteNoEncontradoError"
  }
}

export async function createTrabajo(empresaId: number, dto: CreateTrabajoDTO) {
  // P0 multi-tenant: el cliente debe pertenecer a la empresa.
  if (dto.clienteId != null) {
    const cliente = await prisma.cliente.findFirst({
      where: { id: dto.clienteId, empresaId },
      select: { id: true },
    })
    if (!cliente) throw new OficioClienteNoEncontradoError()
  }

  return prisma.oficioTrabajo.create({
    data: {
      empresaId,
      clienteId: dto.clienteId,
      tipoOficio: dto.tipoOficio,
      titulo: dto.titulo,
      descripcion: dto.descripcion,
      direccion: dto.direccion,
      ubicacionGps: dto.ubicacionGps,
      fechaPactada: dto.fechaPactada ? new Date(dto.fechaPactada) : undefined,
      opcionesPresupuesto: (dto.opcionesPresupuesto as unknown as Prisma.InputJsonValue) ?? Prisma.JsonNull,
      porcentajeSena: dto.porcentajeSena ?? 30,
      validezDias: dto.validezDias ?? 7,
      proximoServiceMeses: dto.proximoServiceMeses,
    },
    include: {
      cliente: true,
    },
  })
}

export async function updateTrabajo(empresaId: number, id: string, dto: UpdateTrabajoDTO) {
  const data: Prisma.OficioTrabajoUpdateInput = {
    ...(dto.tipoOficio ? { tipoOficio: dto.tipoOficio } : {}),
    ...(dto.titulo ? { titulo: dto.titulo } : {}),
    ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion } : {}),
    ...(dto.direccion !== undefined ? { direccion: dto.direccion } : {}),
    ...(dto.ubicacionGps !== undefined ? { ubicacionGps: dto.ubicacionGps } : {}),
    ...(dto.fechaPactada !== undefined
      ? { fechaPactada: dto.fechaPactada ? new Date(dto.fechaPactada) : null }
      : {}),
    ...(dto.estado ? { estado: dto.estado } : {}),
    ...(dto.opcionesPresupuesto !== undefined
      ? { opcionesPresupuesto: (dto.opcionesPresupuesto as unknown as Prisma.InputJsonValue) ?? Prisma.JsonNull }
      : {}),
    ...(dto.opcionElegida !== undefined ? { opcionElegida: dto.opcionElegida } : {}),
    ...(dto.montoAcordado !== undefined ? { montoAcordado: dto.montoAcordado } : {}),
    ...(dto.porcentajeSena !== undefined ? { porcentajeSena: dto.porcentajeSena } : {}),
    ...(dto.fotosAntes ? { fotosAntes: dto.fotosAntes } : {}),
    ...(dto.fotosDespues ? { fotosDespues: dto.fotosDespues } : {}),
    ...(dto.calificacionEstrellas !== undefined ? { calificacionEstrellas: dto.calificacionEstrellas } : {}),
    ...(dto.resenaComentario !== undefined ? { resenaComentario: dto.resenaComentario } : {}),
    ...(dto.garantiaHasta !== undefined
      ? { garantiaHasta: dto.garantiaHasta ? new Date(dto.garantiaHasta) : null }
      : {}),
    ...(dto.proximoServiceMeses !== undefined ? { proximoServiceMeses: dto.proximoServiceMeses } : {}),
    ...(dto.fechaProximoService !== undefined
      ? { fechaProximoService: dto.fechaProximoService ? new Date(dto.fechaProximoService) : null }
      : {}),
  }

  // P0 multi-tenant: scope por empresa; 0 filas => no existe o es de otra empresa.
  const res = await prisma.oficioTrabajo.updateMany({
    where: { id, empresaId },
    data,
  })
  if (res.count === 0) return null

  const trabajo = await prisma.oficioTrabajo.findFirst({
    where: { id, empresaId },
    include: {
      cliente: true,
      asignaciones: { include: { operario: true } },
      gastosMateriales: true,
    },
  })

  // Aprobación manual por el dueño (dashboard: estado → CONFIRMADO) o cambio de monto/seña: CC del saldo
  if (
    trabajo &&
    trabajo.clienteId != null &&
    (trabajo.estado === "CONFIRMADO" || trabajo.estado === "EN_CURSO") &&
    !trabajo.saldoPagado &&
    (dto.estado !== undefined || dto.montoAcordado !== undefined || dto.porcentajeSena !== undefined)
  ) {
    const r = await prisma.$transaction((tx) => asegurarCuentaCobrarOficio(tx, trabajo))
    if (r.cuentaCobrarId != null && r.cuentaCobrarId !== trabajo.cuentaCorrienteId) {
      return { ...trabajo, cuentaCorrienteId: r.cuentaCobrarId }
    }
  }
  return trabajo
}

export async function aprobarPresupuestoPublico(
  tokenPublico: string,
  params: {
    opcionElegida: string
    firmaClienteUrl?: string
    ipFirma?: string
  },
) {
  const trabajo = await prisma.oficioTrabajo.findUnique({
    where: { tokenPublico },
  })

  if (!trabajo) throw new Error("Trabajo no encontrado con el token suministrado")

  const opcionesRaw = (trabajo.opcionesPresupuesto as unknown as OpcionesPresupuestoStructure)?.opciones ?? []
  const elegida = opcionesRaw.find((o) => o.nivel === params.opcionElegida) ?? opcionesRaw[0]

  const montoAcordado = elegida?.total ?? Number(trabajo.montoAcordado ?? 0)
  const garantiaMeses = elegida?.garantiaMeses ?? 3

  const hoy = new Date()
  const garantiaHasta = new Date(hoy.setMonth(hoy.getMonth() + garantiaMeses))

  // Un solo commit: aprobación + CuentaCobrar del saldo (idempotente; sin cliente no se crea CC)
  return prisma.$transaction(async (tx) => {
    const actualizado = await tx.oficioTrabajo.update({
      where: { id: trabajo.id },
      data: {
        estado: "CONFIRMADO",
        opcionElegida: params.opcionElegida,
        montoAcordado,
        firmaClienteUrl: params.firmaClienteUrl,
        garantiaHasta,
      },
    })
    const cc = await asegurarCuentaCobrarOficio(tx, {
      id: trabajo.id,
      empresaId: trabajo.empresaId,
      clienteId: trabajo.clienteId,
      montoAcordado,
      porcentajeSena: trabajo.porcentajeSena,
      cuentaCorrienteId: trabajo.cuentaCorrienteId,
      saldoPagado: trabajo.saldoPagado,
      numero: trabajo.numero,
      fechaPactada: trabajo.fechaPactada,
    })
    return cc.cuentaCobrarId != null && cc.cuentaCobrarId !== actualizado.cuentaCorrienteId
      ? { ...actualizado, cuentaCorrienteId: cc.cuentaCobrarId }
      : actualizado
  })
}

export async function calificarTrabajoPublico(
  tokenPublico: string,
  estrellas: number,
  comentario?: string,
) {
  return prisma.oficioTrabajo.update({
    where: { tokenPublico },
    data: {
      calificacionEstrellas: Math.min(5, Math.max(1, estrellas)),
      resenaComentario: comentario,
    },
  })
}

export async function addGastoMaterial(
  empresaId: number,
  trabajoId: string,
  data: {
    proveedor?: string
    monto: number
    fotoTicketUrl?: string
    ocrDetalle?: string
    reembolsable?: boolean
  },
) {
  // Asegurar pertenencia al tenant
  const trabajo = await prisma.oficioTrabajo.findFirst({
    where: { id: trabajoId, empresaId },
  })
  if (!trabajo) throw new Error("Trabajo no encontrado en esta empresa")

  return prisma.oficioGastoMaterial.create({
    data: {
      trabajoId,
      proveedor: data.proveedor,
      monto: data.monto,
      fotoTicketUrl: data.fotoTicketUrl,
      ocrDetalle: data.ocrDetalle,
      reembolsable: data.reembolsable ?? false,
    },
  })
}

function mapMedioPagoCajaOficio(medio: string): "efectivo" | "transferencia" | "tarjeta_credito" {
  const norm = medio.trim().toLowerCase()
  if (norm === "efectivo") return "efectivo"
  if (norm === "mercadopago" || norm === "tarjeta") return "tarjeta_credito"
  return "transferencia"
}

export async function registrarCobroSaldoTrabajo(
  empresaId: number,
  trabajoId: string,
  input: {
    medioPagoFinal: string
    mpPaymentIdSaldo?: string
  },
) {
  const existing = await prisma.oficioTrabajo.findFirst({
    where: { id: trabajoId, empresaId },
  })
  if (!existing) return null

  const nuevoEstado =
    existing.estado === "PRESUPUESTADO" ||
    existing.estado === "CONFIRMADO" ||
    existing.estado === "EN_CURSO"
      ? "FINALIZADO"
      : existing.estado

  // Gate idempotente: solo el primer cobro (manual o MP) marca saldoPagado y liquida la CC
  const claimed = await prisma.$transaction(async (tx) => {
    const gate = await tx.oficioTrabajo.updateMany({
      where: { id: trabajoId, empresaId, saldoPagado: false },
      data: {
        saldoPagado: true,
        medioPagoFinal: input.medioPagoFinal,
        ...(input.mpPaymentIdSaldo ? { mpPaymentIdSaldo: input.mpPaymentIdSaldo } : {}),
        estado: nuevoEstado,
      },
    })
    if (gate.count === 0) return false
    await liquidarCuentaCobrarOficio(tx, {
      id: existing.id,
      empresaId,
      cuentaCorrienteId: existing.cuentaCorrienteId,
    })
    return true
  })

  // Asentar ingreso automático en caja abierta (best-effort)
  const totalAcordado = Number(existing.montoAcordado || 0)
  const sena = existing.senaPagada
    ? Math.round((totalAcordado * (existing.porcentajeSena || 30)) / 100)
    : 0
  const montoSaldo = Math.max(0, totalAcordado - sena)

  if (claimed && montoSaldo > 0) {
    try {
      const caja = await prisma.caja?.findFirst?.({
        where: { empresaId, estado: "abierta" },
        select: { id: true },
      })
      if (caja) {
        await prisma.movimientoCaja?.create?.({
          data: {
            cajaId: caja.id,
            tipo: "ingreso",
            concepto: `Saldo oficio — ${(existing.titulo || `#${existing.numero}`).slice(0, 60)}`,
            monto: montoSaldo,
            medioPago: mapMedioPagoCajaOficio(input.medioPagoFinal),
            referencia: `OFICIO_SALDO_${existing.id}`,
          },
        })
      }
    } catch (err) {
      console.warn("[oficios] no se pudo asentar movimiento de caja del saldo:", err)
    }
  }

  return prisma.oficioTrabajo.findFirst({
    where: { id: trabajoId, empresaId },
    include: {
      cliente: true,
      asignaciones: { include: { operario: true } },
      gastosMateriales: true,
    },
  })
}
