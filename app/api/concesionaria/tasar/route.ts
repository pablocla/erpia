import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { tasarVehiculoMercado } from "@/lib/concesionaria/meli-autos-service"

export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const marca = String(body.marca || "").trim()
    const modelo = String(body.modelo || "").trim()
    const anio = Number(body.anio)

    if (!marca || !modelo || !anio) {
      return NextResponse.json({ error: "Marca, modelo y año son obligatorios para tasar" }, { status: 400 })
    }

    const res = await tasarVehiculoMercado({
      marca,
      modelo,
      anio,
      kilometros: body.kilometros ? Number(body.kilometros) : undefined,
      estadoEstetico: body.estadoEstetico,
      valorInfoAutoManual: body.valorInfoAutoManual ? Number(body.valorInfoAutoManual) : undefined,
    })

    return NextResponse.json(res)
  } catch (error) {
    console.error("[POST /api/concesionaria/tasar]", error)
    return NextResponse.json({ error: "No se pudo completar la tasación" }, { status: 500 })
  }
}
