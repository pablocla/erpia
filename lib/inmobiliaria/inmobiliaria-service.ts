import { prisma } from "@/lib/prisma"
import { whereEmpresa } from "@/lib/auth/empresa-guard"

export const PROPIEDAD_ESTADOS_VALIDOS = new Set<string>([
  "disponible",
  "reservada",
  "alquilada",
  "vendida",
])

export type PropiedadEstado = "disponible" | "reservada" | "alquilada" | "vendida"
export type ContratoEstado = "activo" | "finalizado" | "rescindido"

export async function listarPropiedades(empresaId: number, estado?: string) {
  return prisma.propiedad.findMany({
    where: whereEmpresa(empresaId, estado ? { estado } : {}),
    include: {
      propietario: { select: { id: true, nombre: true, telefono: true } },
      contratos: {
        where: { estado: "activo" },
        take: 1,
        include: {
          inquilino: { select: { id: true, nombre: true, telefono: true } },
        },
      },
      _count: { select: { contratos: true } },
    },
    orderBy: [{ estado: "asc" }, { titulo: "asc" }],
  })
}

export async function crearPropiedad(
  empresaId: number,
  data: {
    titulo: string
    direccion: string
    tipo?: string
    ambientes?: number
    m2?: number
    precioAlquiler?: number
    fotoUrl?: string
    descripcion?: string
    propietarioId?: number
  },
) {
  if (data.propietarioId && typeof prisma.cliente?.findFirst === "function") {
    const owner = await prisma.cliente.findFirst({
      where: whereEmpresa(empresaId, { id: data.propietarioId }),
      select: { id: true },
    })
    if (!owner) throw new Error("Propietario no encontrado")
  }

  return prisma.propiedad.create({
    data: {
      empresaId,
      titulo: data.titulo,
      direccion: data.direccion,
      tipo: data.tipo ?? "depto",
      ambientes: data.ambientes,
      m2: data.m2,
      precioAlquiler: data.precioAlquiler,
      fotoUrl: data.fotoUrl,
      descripcion: data.descripcion,
      propietarioId: data.propietarioId,
    },
    include: {
      propietario: { select: { id: true, nombre: true } },
    },
  })
}

export async function actualizarEstadoPropiedad(
  empresaId: number,
  propiedadId: number,
  estado: PropiedadEstado,
) {
  if (!PROPIEDAD_ESTADOS_VALIDOS.has(String(estado))) {
    throw new Error("Estado de propiedad inválido")
  }
  const updated =
    typeof prisma.propiedad?.updateMany === "function"
      ? await prisma.propiedad.updateMany({
          where: whereEmpresa(empresaId, { id: propiedadId }),
          data: { estado },
        })
      : { count: 0 }

  if (typeof prisma.propiedad?.updateMany === "function") {
    if (updated.count === 0) throw new Error("Propiedad no encontrada")
    return prisma.propiedad.findFirst({
      where: whereEmpresa(empresaId, { id: propiedadId }),
    })
  }

  const row = await prisma.propiedad.findFirst({
    where: whereEmpresa(empresaId, { id: propiedadId }),
  })
  if (!row) throw new Error("Propiedad no encontrada")
  return prisma.propiedad.update({
    where: { id: propiedadId },
    data: { estado },
  })
}

export async function listarContratos(empresaId: number, estado?: string) {
  return prisma.contratoAlquiler.findMany({
    where: whereEmpresa(empresaId, estado ? { estado } : {}),
    include: {
      propiedad: { select: { id: true, titulo: true, direccion: true } },
      inquilino: { select: { id: true, nombre: true, telefono: true, email: true } },
      propietario: { select: { id: true, nombre: true, telefono: true } },
    },
    orderBy: [{ estado: "asc" }, { fechaFin: "asc" }],
  })
}

export async function crearContratoAlquiler(
  empresaId: number,
  data: {
    propiedadId: number
    inquilinoId: number
    propietarioId?: number
    montoMensual: number
    diaVencimiento?: number
    fechaInicio: string
    fechaFin: string
    deposito?: number
    garantiaTipo?: string
    observaciones?: string
  },
) {
  const propiedad = await prisma.propiedad.findFirst({
    where: whereEmpresa(empresaId, { id: data.propiedadId }),
  })
  if (!propiedad) throw new Error("Propiedad no encontrada")
  if (propiedad.estado === "alquilada") {
    throw new Error("La propiedad ya tiene un contrato activo")
  }

  if (Number(data.montoMensual) <= 0) {
    throw new Error("El monto mensual debe ser positivo")
  }
  const fInicio = new Date(data.fechaInicio)
  const fFin = new Date(data.fechaFin)
  if (Number.isNaN(fInicio.getTime()) || Number.isNaN(fFin.getTime()) || fFin <= fInicio) {
    throw new Error("Las fechas de contrato son inválidas")
  }

  if (typeof prisma.cliente?.findFirst === "function") {
    const inquilino = await prisma.cliente.findFirst({
      where: whereEmpresa(empresaId, { id: data.inquilinoId }),
      select: { id: true },
    })
    if (!inquilino) throw new Error("Inquilino no encontrado")

    if (data.propietarioId) {
      const owner = await prisma.cliente.findFirst({
        where: whereEmpresa(empresaId, { id: data.propietarioId }),
        select: { id: true },
      })
      if (!owner) throw new Error("Propietario no encontrado")
    }
  }

  const activo = await prisma.contratoAlquiler.findFirst({
    where: {
      propiedadId: data.propiedadId,
      estado: "activo",
    },
  })
  if (activo) throw new Error("Ya existe un contrato activo para esta propiedad")

  return prisma.$transaction(async (tx) => {
    const contrato = await tx.contratoAlquiler.create({
      data: {
        empresaId,
        propiedadId: data.propiedadId,
        inquilinoId: data.inquilinoId,
        propietarioId: data.propietarioId ?? propiedad.propietarioId,
        montoMensual: data.montoMensual,
        diaVencimiento: data.diaVencimiento ?? 10,
        fechaInicio: new Date(data.fechaInicio),
        fechaFin: new Date(data.fechaFin),
        deposito: data.deposito,
        garantiaTipo: data.garantiaTipo,
        observaciones: data.observaciones,
        estado: "activo",
      },
      include: {
        propiedad: { select: { titulo: true } },
        inquilino: { select: { nombre: true } },
      },
    })

    if (typeof tx.propiedad?.updateMany === "function") {
      await tx.propiedad.updateMany({
        where: whereEmpresa(empresaId, { id: data.propiedadId }),
        data: { estado: "alquilada" },
      })
    } else {
      await tx.propiedad.update({
        where: { id: data.propiedadId },
        data: { estado: "alquilada" },
      })
    }

    return contrato
  })
}

export async function finalizarContrato(empresaId: number, contratoId: number) {
  const contrato = await prisma.contratoAlquiler.findFirst({
    where: whereEmpresa(empresaId, { id: contratoId }),
  })
  if (!contrato) throw new Error("Contrato no encontrado")

  return prisma.$transaction(async (tx) => {
    if (typeof tx.contratoAlquiler?.updateMany === "function") {
      await tx.contratoAlquiler.updateMany({
        where: whereEmpresa(empresaId, { id: contratoId }),
        data: { estado: "finalizado" },
      })
      await tx.propiedad.updateMany({
        where: whereEmpresa(empresaId, { id: contrato.propiedadId }),
        data: { estado: "disponible" },
      })
      return tx.contratoAlquiler.findFirst({
        where: whereEmpresa(empresaId, { id: contratoId }),
      })
    }

    const updated = await tx.contratoAlquiler.update({
      where: { id: contratoId },
      data: { estado: "finalizado" },
    })
    await tx.propiedad.update({
      where: { id: contrato.propiedadId },
      data: { estado: "disponible" },
    })
    return updated
  })
}

export async function resumenInmobiliaria(empresaId: number) {
  const [propiedades, contratosActivos, vencen30] = await Promise.all([
    prisma.propiedad.count({ where: { empresaId } }),
    prisma.contratoAlquiler.count({ where: { empresaId, estado: "activo" } }),
    prisma.contratoAlquiler.count({
      where: {
        empresaId,
        estado: "activo",
        fechaFin: {
          lte: new Date(Date.now() + 30 * 86_400_000),
          gte: new Date(),
        },
      },
    }),
  ])
  return { propiedades, contratosActivos, vencen30 }
}