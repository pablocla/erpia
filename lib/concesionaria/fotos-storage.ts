/**
 * G-01 — Storage de fotos de unidades (Supabase Storage, server-only).
 * Reutiliza la configuración ya existente del repo (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).
 * Bucket: SUPABASE_FOTOS_BUCKET, o el de documentos (SUPABASE_DOCS_BUCKET, default "docs").
 * El bucket debe permitir lectura pública de objetos para que MeLi Autos y la vitrina vean las fotos.
 * Las claves siempre arrancan con `concesionaria/{empresaId}/{vehiculoId}/`.
 */
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { MAX_FOTOS_UNIDAD, type ImagenDetectada } from "./fotos-config"

export class FotoStorageError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message)
    this.name = "FotoStorageError"
  }
}

export function bucketFotos(): string {
  return process.env.SUPABASE_FOTOS_BUCKET ?? process.env.SUPABASE_DOCS_BUCKET ?? "docs"
}

export function prefijoFotos(empresaId: number, vehiculoId: number): string {
  return `concesionaria/${empresaId}/${vehiculoId}`
}

function getClient() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return null
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

export function storageFotosConfigurado(): boolean {
  return Boolean(
    (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL) && process.env.SUPABASE_SERVICE_ROLE_KEY,
  )
}

export async function subirFotoUnidad(params: {
  empresaId: number
  vehiculoId: number
  bytes: Uint8Array
  imagen: ImagenDetectada
}): Promise<{ url: string; path: string }> {
  const client = getClient()
  if (!client) {
    throw new FotoStorageError(
      "El almacenamiento de fotos no está configurado en este entorno (faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).",
      503,
      "STORAGE_NO_CONFIGURADO",
    )
  }
  const bucket = client.storage.from(bucketFotos())
  const prefijo = prefijoFotos(params.empresaId, params.vehiculoId)

  const { data: existentes, error: listError } = await bucket.list(prefijo, { limit: MAX_FOTOS_UNIDAD + 1 })
  if (listError) {
    throw new FotoStorageError("No se pudo consultar el almacenamiento de fotos", 502, "STORAGE_ERROR")
  }
  if ((existentes?.length ?? 0) >= MAX_FOTOS_UNIDAD) {
    throw new FotoStorageError(
      `La unidad ya tiene ${MAX_FOTOS_UNIDAD} fotos (máximo). Quitá alguna antes de subir otra.`,
      409,
      "LIMITE_FOTOS",
    )
  }

  const path = `${prefijo}/${randomUUID()}.${params.imagen.ext}`
  const { error } = await bucket.upload(path, params.bytes, {
    contentType: params.imagen.mime,
    upsert: false,
    cacheControl: "31536000",
  })
  if (error) {
    throw new FotoStorageError("No se pudo guardar la foto", 502, "STORAGE_ERROR")
  }
  const { data } = bucket.getPublicUrl(path)
  return { url: data.publicUrl, path }
}
