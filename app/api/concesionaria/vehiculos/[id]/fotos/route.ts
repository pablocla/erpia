import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext, whereEmpresa } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { MAX_FOTO_BYTES, detectarImagen } from "@/lib/concesionaria/fotos-config"
import { FotoStorageError, storageFotosConfigurado, subirFotoUnidad } from "@/lib/concesionaria/fotos-storage"

/**
 * POST /api/concesionaria/vehiculos/[id]/fotos
 * Body: bytes crudos de la imagen (Content-Type image/jpeg | image/png | image/webp).
 * Valida el tipo por firma binaria, tamaño ≤ 4 MB y máximo 10 fotos por unidad.
 * 404 si la unidad no es de la empresa del usuario. Devuelve { url } para guardar en ficha.fotos.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  const vehiculoId = Number((await params).id)
  if (!Number.isInteger(vehiculoId) || vehiculoId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 })
  }

  const vehiculo = await prisma.vehiculoConcesionaria.findFirst({
    where: whereEmpresa(auth.auth.empresaId, { id: vehiculoId }),
    select: { id: true },
  })
  if (!vehiculo) {
    return NextResponse.json({ error: "Vehículo no encontrado", code: "VEHICULO_NO_ENCONTRADO" }, { status: 404 })
  }

  if (!storageFotosConfigurado()) {
    return NextResponse.json(
      {
        error: "El almacenamiento de fotos no está configurado en este entorno.",
        code: "STORAGE_NO_CONFIGURADO",
      },
      { status: 503 },
    )
  }

  const declarado = Number(request.headers.get("content-length") ?? 0)
  if (declarado > MAX_FOTO_BYTES) {
    return NextResponse.json(
      { error: "La foto supera el máximo de 4 MB", code: "FOTO_MUY_GRANDE" },
      { status: 413 },
    )
  }

  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.byteLength === 0) {
    return NextResponse.json({ error: "Archivo vacío", code: "FOTO_VACIA" }, { status: 400 })
  }
  if (bytes.byteLength > MAX_FOTO_BYTES) {
    return NextResponse.json(
      { error: "La foto supera el máximo de 4 MB", code: "FOTO_MUY_GRANDE" },
      { status: 413 },
    )
  }
  const imagen = detectarImagen(bytes)
  if (!imagen) {
    return NextResponse.json(
      { error: "Formato no soportado. Subí una imagen JPG, PNG o WebP.", code: "FORMATO_NO_SOPORTADO" },
      { status: 415 },
    )
  }

  try {
    const { url, path } = await subirFotoUnidad({
      empresaId: auth.auth.empresaId,
      vehiculoId,
      bytes,
      imagen,
    })
    return NextResponse.json({ url, path }, { status: 201 })
  } catch (error) {
    if (error instanceof FotoStorageError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error("[POST /api/concesionaria/vehiculos/[id]/fotos]", error)
    return NextResponse.json({ error: "Error al subir la foto" }, { status: 500 })
  }
}
