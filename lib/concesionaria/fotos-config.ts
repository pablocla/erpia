/**
 * G-01 — Fotos de unidad: constantes y validación por magic bytes (sin dependencias).
 * Se usa tanto en cliente (wizard) como en servidor (ruta de upload).
 */

/** Máximo de fotos por unidad (MeLi Autos y Vitrina). */
export const MAX_FOTOS_UNIDAD = 10

/** Tope por archivo en el servidor. Vercel limita el body a ~4,5 MB; el cliente redimensiona antes de subir. */
export const MAX_FOTO_BYTES = 4 * 1024 * 1024

export type ImagenDetectada = { mime: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp" }

/** Detecta el tipo real de imagen por firma binaria (no confía en Content-Type ni en la extensión). */
export function detectarImagen(bytes: Uint8Array): ImagenDetectada | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" }
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" }
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" }
  }
  return null
}
