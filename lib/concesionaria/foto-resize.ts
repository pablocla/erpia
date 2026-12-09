/**
 * G-01 — Redimensiona la foto en el navegador antes de subirla (solo cliente).
 * Sin librerías: canvas + createImageBitmap. Lado máximo 1600 px, JPEG calidad 0.82.
 * Las fotos de celular (4–12 MB) quedan en ~300–700 KB, dentro del límite de 4 MB del servidor.
 */
import { MAX_FOTO_BYTES } from "./fotos-config"

export async function redimensionarFoto(file: File, maxLado = 1600, calidad = 0.82): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file)
    const escala = Math.min(1, maxLado / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * escala))
    const h = Math.max(1, Math.round(bitmap.height * escala))
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("canvas")
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close?.()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", calidad))
    if (blob && blob.size > 0) return blob
  } catch {
    // cae al archivo original
  }
  if (file.size > MAX_FOTO_BYTES) {
    throw new Error(`"${file.name}" pesa más de 4 MB y no se pudo comprimir`)
  }
  return file
}
