/**
 * Historia Clínica Service — Medical records (Veterinary / Health)
 */

import { prisma } from "@/lib/prisma"
import { z } from "zod"

/**
 * Lista blanca de campos editables del paciente (runtime). `.strict()` rechaza cualquier otra clave
 * (clienteId, id, consultas, relaciones...) => error 400, sin escribir.
 */
export const actualizarPacienteSchema = z
  .object({
    nombre: z.string().min(1).max(200).optional(),
    especie: z.string().max(100).optional(),
    raza: z.string().max(100).optional(),
    sexo: z.string().max(20).optional(),
    peso: z.number().nonnegative().optional(),
    notas: z.string().max(5000).optional(),
    activo: z.boolean().optional(),
  })
  .strict()

export class PacienteDatosInvalidosError extends Error {
  readonly status = 400
  constructor() {
    super("Datos de paciente inválidos")
    this.name = "PacienteDatosInvalidosError"
  }
}

export class HistoriaClinicaService {
  async listarPacientes(empresaId: number, filters: {
    clienteId?: number
    search?: string
    especie?: string
  } = {}) {
    const where: Record<string, unknown> = {
      cliente: { empresaId },
      activo: true,
    }
    if (filters.clienteId) where.clienteId = filters.clienteId
    if (filters.especie) where.especie = filters.especie
    if (filters.search) {
      where.OR = [
        { nombre: { contains: filters.search, mode: "insensitive" } },
        { chip: { contains: filters.search, mode: "insensitive" } },
      ]
    }

    return prisma.paciente.findMany({
      where,
      include: {
        cliente: { select: { id: true, nombre: true, telefono: true } },
        _count: { select: { consultas: true } },
      },
      orderBy: { nombre: "asc" },
    })
  }

  async obtenerPaciente(pacienteId: number, empresaId: number) {
    return prisma.paciente.findFirst({
      where: {
        id: pacienteId,
        cliente: { empresaId },
      },
      include: {
        cliente: true,
        consultas: {
          orderBy: { fecha: "desc" },
          take: 20,
        },
      },
    })
  }

  async crearPaciente(data: {
    nombre: string
    clienteId: number
    especie?: string
    raza?: string
    sexo?: string
    fechaNac?: string
    peso?: number
    chip?: string
    notas?: string
  }) {
    return prisma.paciente.create({
      data: {
        nombre: data.nombre,
        clienteId: data.clienteId,
        especie: data.especie,
        raza: data.raza,
        sexo: data.sexo,
        fechaNac: data.fechaNac ? new Date(data.fechaNac) : undefined,
        peso: data.peso,
        chip: data.chip,
        notas: data.notas,
      },
      include: { cliente: { select: { id: true, nombre: true } } },
    })
  }

  async actualizarPaciente(pacienteId: number, data: Partial<{
    nombre: string
    especie: string
    raza: string
    sexo: string
    peso: number
    notas: string
    activo: boolean
  }>) {
    const parsed = actualizarPacienteSchema.safeParse(data)
    if (!parsed.success) throw new PacienteDatosInvalidosError()

    return prisma.paciente.update({
      where: { id: pacienteId },
      data: parsed.data,
    })
  }

  async registrarConsulta(data: {
    pacienteId: number
    motivo: string
    diagnostico?: string
    tratamiento?: string
    observaciones?: string
    peso?: number
    temperatura?: number
    proximaVisita?: string
  }) {
    const consulta = await prisma.consulta.create({
      data: {
        pacienteId: data.pacienteId,
        motivo: data.motivo,
        diagnostico: data.diagnostico,
        tratamiento: data.tratamiento,
        observaciones: data.observaciones,
        peso: data.peso,
        temperatura: data.temperatura,
        proximaVisita: data.proximaVisita ? new Date(data.proximaVisita) : undefined,
      },
    })

    // Update patient weight if provided
    if (data.peso) {
      await prisma.paciente.update({
        where: { id: data.pacienteId },
        data: { peso: data.peso },
      })
    }

    return consulta
  }

  async listarConsultas(pacienteId: number, page = 1, limit = 20) {
    const skip = (page - 1) * limit
    const [consultas, total] = await Promise.all([
      prisma.consulta.findMany({
        where: { pacienteId },
        orderBy: { fecha: "desc" },
        skip,
        take: limit,
      }),
      prisma.consulta.count({ where: { pacienteId } }),
    ])

    return { consultas, total, page, limit }
  }
}

export const historiaClinicaService = new HistoriaClinicaService()
