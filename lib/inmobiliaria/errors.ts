import { NextResponse } from "next/server"

/**
 * Recurso inexistente **o de otra empresa**: las dos cosas se informan igual (404) para no filtrar
 * la existencia de ids de otros tenants.
 */
export class InmobiliariaNotFoundError extends Error {
  readonly status = 404
  constructor(message: string) {
    super(message)
    this.name = "InmobiliariaNotFoundError"
  }
}

/** 404 para recurso ajeno/inexistente, 400 para el resto de los errores de validación de negocio. */
export function respuestaErrorInmobiliaria(e: unknown, fallback: string): NextResponse {
  if (e instanceof InmobiliariaNotFoundError) {
    return NextResponse.json({ error: e.message }, { status: 404 })
  }
  return NextResponse.json({ error: e instanceof Error ? e.message : fallback }, { status: 400 })
}
