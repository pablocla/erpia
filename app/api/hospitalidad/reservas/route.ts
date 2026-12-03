import { NextRequest, NextResponse } from "next/server"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { z } from "zod"
import { CerraduraIoTService } from "@/lib/iot/cerraduras-service"

const createReservaSchema = z.object({
  clienteId: z.number().int().positive(),
  habitacionId: z.number().int().positive(),
  checkIn: z.string().datetime(),
  checkOut: z.string().datetime(),
  origen: z.string().default("Directa"),
  precioTotal: z.number().nonnegative(),
})

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  try {
    const body = await request.json().catch(() => null)
    const data = createReservaSchema.parse(body)

    // Tenant scope (P0): habitación y cliente del body tienen que ser de la empresa de la sesión.
    // Si no, 404 genérico: no se crea la reserva ni se genera/devuelve PIN de cerradura.
    const [habitacion, cliente] = await Promise.all([
      prisma.habitacion.findFirst({
        where: whereEmpresa(ctx.auth.empresaId, { id: data.habitacionId }),
        select: { id: true },
      }),
      prisma.cliente.findFirst({
        where: whereEmpresa(ctx.auth.empresaId, { id: data.clienteId, deletedAt: null }),
        select: { id: true },
      }),
    ])
    if (!habitacion) {
      return NextResponse.json({ error: "Habitación no encontrada" }, { status: 404 })
    }
    if (!cliente) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 })
    }

    // Validar disponibilidad
    const superposicion = await prisma.reservaHotel.findFirst({
      where: {
        ...whereEmpresa(ctx.auth.empresaId),
        habitacionId: data.habitacionId,
        estado: { notIn: ["Cancelada", "CheckOut"] },
        OR: [
          {
            checkIn: { lte: new Date(data.checkOut) },
            checkOut: { gte: new Date(data.checkIn) }
          }
        ]
      }
    })

    if (superposicion) {
      return NextResponse.json(
        { error: "La habitación no está disponible en las fechas seleccionadas." },
        { status: 409 }
      )
    }

    // Crear la reserva
    const reserva = await prisma.reservaHotel.create({
      data: {
        empresaId: ctx.auth.empresaId,
        clienteId: data.clienteId,
        habitacionId: data.habitacionId,
        checkIn: new Date(data.checkIn),
        checkOut: new Date(data.checkOut),
        origen: data.origen,
        precioTotal: data.precioTotal,
        saldoPendiente: data.precioTotal, // Asume que no hay cobro anticipado aún
        estado: "Confirmada",
      }
    })

    // Chequear si la habitación tiene cerradura IoT
    // Solo cerraduras de la misma empresa (nunca el PIN de otro tenant).
    const cerradura = await prisma.cerraduraIoT.findFirst({
      where: whereEmpresa(ctx.auth.empresaId, { habitacionId: reserva.habitacionId }),
    })

    let pinTemporal = null
    if (cerradura) {
      const iotService = new CerraduraIoTService({ proveedor: cerradura.proveedor as any })
      const llave = await iotService.generarLlaveTemporal(
        ctx.auth.empresaId,
        reserva.id,
        cerradura.id
      )
      pinTemporal = llave.pinCode
    }

    return NextResponse.json({
      reserva,
      llaveGenerada: !!cerradura,
      pinTemporal
    })

  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 })
    }
    console.error("[API_RESERVAS_POST]", error)
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext(request)
  if (!ctx.ok) return ctx.response

  const { searchParams } = new URL(request.url)
  const estado = searchParams.get("estado")

  try {
    const reservas = await prisma.reservaHotel.findMany({
      where: {
        ...whereEmpresa(ctx.auth.empresaId),
        ...(estado ? { estado } : {})
      },
      include: {
        cliente: { select: { nombre: true, email: true } },
        habitacion: { select: { numero: true, tipo: true } }
      },
      orderBy: { checkIn: "asc" }
    })
    
    return NextResponse.json(reservas)
  } catch (error) {
    return NextResponse.json({ error: "Error al obtener reservas" }, { status: 500 })
  }
}
