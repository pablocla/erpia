import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { estadosFinancierosService } from "@/lib/contabilidad/estados-financieros-service"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ action: string }> }
) {
  try {
    const auth = await getAuthContext(request)
    if (!auth.ok) return auth.response

    const { action } = await params

    if (action === "refundicion") {
      const ejercicioAbierto = await prisma.ejercicioContable.findFirst({
        where: { empresaId: auth.auth.empresaId, estado: "abierto" },
        orderBy: { fechaInicio: "desc" },
      })
      if (!ejercicioAbierto) {
        return NextResponse.json(
          { error: "No hay un ejercicio abierto para refundir. Creá el ejercicio antes de cerrar." },
          { status: 400 },
        )
      }
      const resultado = await estadosFinancierosService.cerrarEjercicio(
        ejercicioAbierto.id,
        auth.auth.empresaId,
      )
      return NextResponse.json({ success: true, result: resultado })
    }

    const result = await prisma.$transaction(async (tx) => {
      // Obtenemos el último número de asiento
      const ultimoAsiento = await tx.asientoContable.findFirst({
        where: { empresaId: auth.auth.empresaId },
        orderBy: { numero: 'desc' }
      })
      const nroAsiento = (ultimoAsiento?.numero || 0) + 1

      if (action === "amortizaciones") {
        // En un caso real: tx.activoFijo.findMany() -> calcular y amortizar
        // Simulamos la generación del asiento
        return await tx.asientoContable.create({
          data: {
            empresaId: auth.auth.empresaId,
            numero: nroAsiento,
            fecha: new Date(),
            descripcion: "Amortización Mensual de Activos Fijos",
            tipo: "manual"
          }
        })
      } 
      
      if (action === "diferencia-cambio") {
        return await tx.asientoContable.create({
          data: {
            empresaId: auth.auth.empresaId,
            numero: nroAsiento,
            fecha: new Date(),
            descripcion: "Ajuste por Diferencia de Cambio a Fecha de Cierre",
            tipo: "manual"
          }
        })
      } 
      
      throw new Error("Acción de cierre no reconocida")
    })

    return NextResponse.json({ success: true, result })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error interno"
    console.error("Error en cierre mensual:", error)
    const negocio = /no encontrado|ya está cerrado|No hay movimientos|no reconocida|ejercicio abierto/i.test(message)
    return NextResponse.json({ error: message }, { status: negocio ? 400 : 500 })
  }
}
