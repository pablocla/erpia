/**
 * G-01 — Carga de datos (siempre acotada a la empresa del usuario) para los PDFs legales.
 * Sin schema nuevo: unidad = VehiculoConcesionaria, ficha/operación = NicheMovimiento.
 */
import { prisma } from "@/lib/prisma"
import { whereEmpresa } from "@/lib/auth/empresa-guard"
import { obtenerCotizacionActual } from "@/lib/config/cotizacion-auto-service"
import {
  CONCESIONARIA_SKU,
  normalizeFichaMeta,
  type FichaVehiculoMeta,
} from "./concesionaria-service"
import type { AgenciaDoc, OperacionDoc, TipoCambioDoc, VehiculoDoc } from "./documentos-legales"

export interface UnidadDocumentoData {
  vehiculo: VehiculoDoc & { id: number; consignacion: boolean }
  ficha: FichaVehiculoMeta
  agencia: AgenciaDoc
}

/** null si la unidad no existe o es de otra empresa (la ruta responde 404). */
export async function cargarUnidadParaDocumento(
  empresaId: number,
  vehiculoId: number,
): Promise<UnidadDocumentoData | null> {
  const vehiculo = await prisma.vehiculoConcesionaria.findFirst({
    where: whereEmpresa(empresaId, { id: vehiculoId }),
  })
  if (!vehiculo) return null

  const [fichas, empresa] = await Promise.all([
    prisma.nicheMovimiento.findMany({
      where: whereEmpresa(empresaId, { appSku: CONCESIONARIA_SKU, categoria: "ficha_vehiculo" }),
    }),
    prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { nombre: true, razonSocial: true, cuit: true, direccion: true, telefono: true, condicionIva: true },
    }),
  ])
  const fichaRow = fichas.find(
    (m) => Number((m.metadata as Record<string, unknown> | null)?.vehiculoId) === vehiculoId,
  )
  const ficha = normalizeFichaMeta(vehiculoId, (fichaRow?.metadata as Partial<FichaVehiculoMeta> | null) ?? undefined)

  return {
    vehiculo: {
      id: vehiculo.id,
      patente: vehiculo.patente,
      marca: vehiculo.marca,
      modelo: vehiculo.modelo,
      anio: vehiculo.anio,
      kilometros: vehiculo.kilometros,
      precioVenta: Number(vehiculo.precioVenta),
      consignacion: Boolean(vehiculo.consignacion),
    },
    ficha,
    agencia: {
      razonSocial: empresa?.razonSocial || empresa?.nombre || "Agencia",
      cuit: empresa?.cuit ?? "",
      direccion: empresa?.direccion,
      telefono: empresa?.telefono,
      condicionIva: empresa?.condicionIva,
    },
  }
}

/** Última operación de venta cerrada de la unidad (tipo "venta"); null si solo hay reserva o nada. */
export async function cargarVentaDeUnidad(empresaId: number, vehiculoId: number): Promise<OperacionDoc | null> {
  const movs = await prisma.nicheMovimiento.findMany({
    where: whereEmpresa(empresaId, { appSku: CONCESIONARIA_SKU, categoria: "operacion_venta" }),
    orderBy: { createdAt: "desc" },
  })
  const mov = movs.find((m) => {
    const meta = (m.metadata as Record<string, unknown> | null) ?? {}
    return Number(meta.vehiculoId) === vehiculoId && String(meta.tipo ?? "") === "venta"
  })
  if (!mov) return null
  const meta = (mov.metadata as Record<string, unknown> | null) ?? {}
  const n = (v: unknown) => Number(v ?? 0) || 0
  return {
    id: mov.id,
    tipo: "venta",
    compradorNombre: String(meta.compradorNombre ?? ""),
    compradorDni: meta.compradorDni ? String(meta.compradorDni) : undefined,
    compradorTelefono: meta.compradorTelefono ? String(meta.compradorTelefono) : undefined,
    moneda: meta.moneda === "USD" ? "USD" : "ARS",
    precioCierre: Number(mov.monto),
    senaMonto: n(meta.senaMonto),
    efectivoUsd: n(meta.efectivoUsd),
    efectivoArs: n(meta.efectivoArs),
    transferenciaArs: n(meta.transferenciaArs),
    chequesArs: n(meta.chequesArs),
    financiadoArs: n(meta.financiadoArs),
    cuotasCantidad: n(meta.cuotasCantidad),
    montoCuota: n(meta.montoCuota),
    vendedorNombre: meta.vendedorNombre ? String(meta.vendedorNombre) : undefined,
    permuta: (meta.permuta as OperacionDoc["permuta"]) ?? null,
    notas: meta.notas ? String(meta.notas) : undefined,
    createdAt: mov.createdAt.toISOString(),
  }
}

/** Dólar oficial (venta) más reciente guardado por el sistema; null si no hay cotización cargada. */
export async function cargarTipoCambioReferencia(): Promise<TipoCambioDoc | null> {
  try {
    const cot = await obtenerCotizacionActual("USD_OFICIAL")
    if (!cot) return null
    const valor = Number(cot.venta)
    if (!Number.isFinite(valor) || valor <= 0) return null
    return { valor, fecha: new Date(cot.fecha).toISOString(), fuente: cot.fuente }
  } catch {
    return null
  }
}
