import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { obtenerCredencialesIntegracion } from "@/lib/integrations/credentials"
import { MAX_FOTOS_UNIDAD } from "./fotos-config"

export const CONCESIONARIA_SKU = "niche.concesionaria"

export type EstadoTransferencia = "pendiente" | "en_gestoria" | "transferido"

export interface LegajoAutomotor {
  tiene08Firmado: boolean
  tieneTitulo: boolean
  tieneCedula: boolean
  tieneInformeDominio: boolean
  tieneVerificacionPolicial: boolean
  tieneLibreDeudaMultas: boolean
  tieneLibreDeudaPatentes: boolean
  tieneVtv: boolean
  estadoTransferencia: EstadoTransferencia
  gestorAsignado?: string
  fechaLimiteTransferencia?: string
}

export interface MeliAutoMeta {
  itemId?: string
  permalink?: string
  status?: string
  listingType?: string
  syncedAt?: string
  lastError?: string
}

export interface FichaVehiculoMeta {
  vehiculoId: number
  version?: string
  color?: string
  combustible?: string
  transmision?: string
  puertas?: number | string
  motor?: string
  chasis?: string
  condicion?: "used" | "new"
  moneda: "ARS" | "USD"
  precioTomaUsd?: number
  precioVentaUsd?: number
  valorInfoAuto?: number
  fotos?: string[]
  compartirRedB2B?: boolean
  precioColega?: number
  consignanteNombre?: string
  consignanteTelefono?: string
  consignanteDni?: string
  comisionPct?: number
  comisionFija?: number
  /** G-01: plazo del contrato de consignación, en días corridos */
  consignacionPlazoDias?: number
  /** G-01: precio mínimo autorizado por el consignante (en la moneda de la ficha) */
  precioMinimo?: number
  /** G-01: quién paga alistamiento/gestoría */
  gastosACargo?: "consignante" | "agencia" | "compartidos"
  legajo: LegajoAutomotor
  meli?: MeliAutoMeta
}

export interface GastoUnidadInput {
  vehiculoId: number
  concepto: string
  rubroGasto: string
  monto: number
  moneda?: "ARS" | "USD"
  fecha?: string
  comprobante?: string
}

export interface ConsultaLeadInput {
  vehiculoId?: number | null
  nombre: string
  telefono?: string
  email?: string
  canal: "whatsapp" | "mercadolibre" | "instagram" | "vitrina" | "salon" | "telefono"
  vendedorAsignado?: string
  estado?: "nuevo" | "contactado" | "test_drive" | "negociando" | "cerrado" | "perdido"
  ofertaMonto?: number
  proximoSeguimiento?: string
  notas?: string
}

export interface OperacionVentaInput {
  vehiculoId: number
  tipo: "reserva" | "venta"
  compradorNombre: string
  compradorDni?: string
  compradorTelefono?: string
  clienteId?: number | null
  moneda: "ARS" | "USD"
  precioCierre: number
  senaMonto?: number
  efectivoUsd?: number
  efectivoArs?: number
  transferenciaArs?: number
  chequesArs?: number
  financiadoArs?: number
  cuotasCantidad?: number
  montoCuota?: number
  vendedorNombre?: string
  comisionVendedorPct?: number
  venceReserva?: string
  notas?: string
  permuta?: {
    patente: string
    marca: string
    modelo: string
    anio: number
    kilometros?: number
    valorToma: number
    moneda?: "ARS" | "USD"
  }
}

export class ConcesionariaError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = "CONCESIONARIA_ERROR",
  ) {
    super(message)
    this.name = "ConcesionariaError"
  }
}

export const DEFAULT_LEGAJO: LegajoAutomotor = {
  tiene08Firmado: false,
  tieneTitulo: false,
  tieneCedula: false,
  tieneInformeDominio: false,
  tieneVerificacionPolicial: false,
  tieneLibreDeudaMultas: false,
  tieneLibreDeudaPatentes: false,
  tieneVtv: false,
  estadoTransferencia: "pendiente",
}

export function normalizeFichaMeta(
  vehiculoId: number,
  raw?: Partial<FichaVehiculoMeta> | null,
): FichaVehiculoMeta {
  const leg = raw?.legajo ?? ({} as Partial<LegajoAutomotor>)
  return {
    vehiculoId,
    version: raw?.version,
    color: raw?.color,
    combustible: raw?.combustible ?? "Nafta",
    transmision: raw?.transmision ?? "Manual",
    puertas: raw?.puertas ?? 5,
    motor: raw?.motor,
    chasis: raw?.chasis,
    condicion: raw?.condicion === "new" ? "new" : "used",
    moneda: raw?.moneda === "USD" ? "USD" : "ARS",
    precioTomaUsd: raw?.precioTomaUsd != null ? Number(raw.precioTomaUsd) : undefined,
    precioVentaUsd: raw?.precioVentaUsd != null ? Number(raw.precioVentaUsd) : undefined,
    valorInfoAuto: raw?.valorInfoAuto != null ? Number(raw.valorInfoAuto) : undefined,
    fotos: Array.isArray(raw?.fotos)
      ? raw.fotos.filter((f): f is string => typeof f === "string" && f.trim().length > 0).slice(0, MAX_FOTOS_UNIDAD)
      : [],
    compartirRedB2B: Boolean(raw?.compartirRedB2B),
    precioColega: raw?.precioColega != null ? Number(raw.precioColega) : undefined,
    consignanteNombre: raw?.consignanteNombre,
    consignanteTelefono: raw?.consignanteTelefono,
    consignanteDni: raw?.consignanteDni,
    comisionPct: raw?.comisionPct != null ? Number(raw.comisionPct) : undefined,
    comisionFija: raw?.comisionFija != null ? Number(raw.comisionFija) : undefined,
    consignacionPlazoDias:
      raw?.consignacionPlazoDias != null && Number(raw.consignacionPlazoDias) > 0
        ? Math.round(Number(raw.consignacionPlazoDias))
        : undefined,
    precioMinimo:
      raw?.precioMinimo != null && Number(raw.precioMinimo) > 0 ? Number(raw.precioMinimo) : undefined,
    gastosACargo:
      raw?.gastosACargo === "consignante" || raw?.gastosACargo === "agencia" || raw?.gastosACargo === "compartidos"
        ? raw.gastosACargo
        : undefined,
    legajo: {
      tiene08Firmado: Boolean(leg.tiene08Firmado),
      tieneTitulo: Boolean(leg.tieneTitulo),
      tieneCedula: Boolean(leg.tieneCedula),
      tieneInformeDominio: Boolean(leg.tieneInformeDominio),
      tieneVerificacionPolicial: Boolean(leg.tieneVerificacionPolicial),
      tieneLibreDeudaMultas: Boolean(leg.tieneLibreDeudaMultas),
      tieneLibreDeudaPatentes: Boolean(leg.tieneLibreDeudaPatentes),
      tieneVtv: Boolean(leg.tieneVtv),
      estadoTransferencia: leg.estadoTransferencia ?? "pendiente",
      gestorAsignado: leg.gestorAsignado,
      fechaLimiteTransferencia: leg.fechaLimiteTransferencia,
    },
    meli: raw?.meli,
  }
}

export function calcularLegajoScore(legajo?: Partial<LegajoAutomotor> | null) {
  const checks = [
    Boolean(legajo?.tiene08Firmado),
    Boolean(legajo?.tieneTitulo),
    Boolean(legajo?.tieneCedula),
    Boolean(legajo?.tieneInformeDominio),
    Boolean(legajo?.tieneVerificacionPolicial),
    Boolean(legajo?.tieneLibreDeudaMultas),
    Boolean(legajo?.tieneLibreDeudaPatentes),
    Boolean(legajo?.tieneVtv),
  ]
  const completos = checks.filter(Boolean).length
  const total = 8
  return {
    completos,
    total,
    porcentaje: Math.round((completos / total) * 100),
    listoTransferir: Boolean(legajo?.tiene08Firmado) && Boolean(legajo?.tieneTitulo) && Boolean(legajo?.tieneInformeDominio),
  }
}

export function calcularMargenUnidad(params: {
  precioToma: number
  precioVenta: number
  gastosTotal: number
  comisionVendedor?: number
}) {
  const toma = Number(params.precioToma || 0)
  const venta = Number(params.precioVenta || 0)
  const gastos = Number(params.gastosTotal || 0)
  const comision = Number(params.comisionVendedor || 0)
  const costoTotal = toma + gastos + comision
  const margenNeto = venta - costoTotal
  const margenPct = venta > 0 ? Math.round((margenNeto / venta) * 1000) / 10 : 0
  return { costoTotal, margenNeto, margenPct }
}

export function calcularDiasEnStock(createdAt: Date | string, now = new Date()) {
  const start = new Date(createdAt).getTime()
  const diffDays = Math.max(0, Math.floor((now.getTime() - start) / 86_400_000))
  return {
    dias: diffDays,
    alertaInmovilizado: diffDays >= 60,
  }
}

export function buildWhatsAppFichaUrl(params: {
  telefono?: string | null
  agenciaNombre: string
  vehiculo: { marca: string; modelo: string; anio: number; kilometros: number; precioVenta: number }
  ficha?: Partial<FichaVehiculoMeta> | null
  publicUrl?: string
}) {
  const digits = (params.telefono ?? "").replace(/\D/g, "")
  const esUsd = params.ficha?.moneda === "USD"
  const precio = esUsd
    ? `USD ${Number(params.ficha?.precioVentaUsd || params.vehiculo.precioVenta || 0).toLocaleString("es-AR")}`
    : `$${Number(params.vehiculo.precioVenta || 0).toLocaleString("es-AR")}`
  const version = params.ficha?.version ? ` ${params.ficha.version}` : ""
  const texto = [
    `Hola! Te paso la ficha de ${params.agenciaNombre}:`,
    `*${params.vehiculo.marca} ${params.vehiculo.modelo}${version} (${params.vehiculo.anio})*`,
    `Km: ${Number(params.vehiculo.kilometros || 0).toLocaleString("es-AR")} · ${params.ficha?.combustible ?? "Nafta"} · ${params.ficha?.transmision ?? "Manual"}`,
    `Precio: *${precio}*`,
    params.publicUrl ? `Ver fotos y detalles: ${params.publicUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n")

  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/"
  return `${base}?text=${encodeURIComponent(texto)}`
}

export class ConcesionariaService {
  async getResumenConsolidado(empresaId: number) {
    const [vehiculosRaw, movimientos, empresa, mlCreds] = await Promise.all([
      prisma.vehiculoConcesionaria.findMany({
        where: { empresaId, activo: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.nicheMovimiento.findMany({
        where: { empresaId, appSku: CONCESIONARIA_SKU },
        orderBy: { createdAt: "desc" },
      }),
      prisma.empresa.findUnique({
        where: { id: empresaId },
        select: { id: true, nombre: true, direccion: true, telefono: true, email: true },
      }),
      obtenerCredencialesIntegracion(empresaId, "mercado_libre"),
    ])

    const fichaByVehiculo = new Map<number, { id: number; meta: FichaVehiculoMeta }>()
    const gastosByVehiculo = new Map<number, Array<Record<string, unknown>>>()
    const consultasCountByVehiculo = new Map<number, number>()
    const gastos: Array<Record<string, unknown>> = []
    const operaciones: Array<Record<string, unknown>> = []
    const consultas: Array<Record<string, unknown>> = []

    const nowMs = Date.now()

    for (const mov of movimientos) {
      const meta = (mov.metadata as Record<string, unknown> | null) ?? {}
      const vid = Number(meta.vehiculoId || 0)

      if (mov.categoria === "ficha_vehiculo" && vid > 0 && !fichaByVehiculo.has(vid)) {
        fichaByVehiculo.set(vid, {
          id: mov.id,
          meta: normalizeFichaMeta(vid, meta as unknown as Partial<FichaVehiculoMeta>),
        })
      } else if (mov.categoria === "gasto_unidad") {
        const gastoItem = {
          id: mov.id,
          vehiculoId: vid,
          concepto: mov.titulo,
          rubroGasto: String(meta.rubroGasto ?? "Varios"),
          monto: Number(mov.monto),
          moneda: String(meta.moneda ?? "ARS"),
          fecha: String(meta.fecha ?? mov.createdAt.toISOString().slice(0, 10)),
          comprobante: meta.comprobante ? String(meta.comprobante) : undefined,
        }
        gastos.push(gastoItem)
        if (vid > 0) {
          const list = gastosByVehiculo.get(vid) ?? []
          list.push(gastoItem)
          gastosByVehiculo.set(vid, list)
        }
      } else if (mov.categoria === "operacion_venta") {
        operaciones.push({
          id: mov.id,
          vehiculoId: vid,
          vehiculoLabel: String(meta.vehiculoLabel ?? mov.titulo),
          patente: String(meta.patente ?? ""),
          tipo: String(meta.tipo ?? (mov.estado === "reserva" ? "reserva" : "venta")),
          estado: mov.estado,
          compradorNombre: String(meta.compradorNombre ?? ""),
          compradorDni: String(meta.compradorDni ?? ""),
          compradorTelefono: String(meta.compradorTelefono ?? ""),
          moneda: String(meta.moneda ?? "ARS"),
          precioCierre: Number(mov.monto),
          senaMonto: Number(meta.senaMonto ?? 0),
          efectivoUsd: Number(meta.efectivoUsd ?? 0),
          efectivoArs: Number(meta.efectivoArs ?? 0),
          transferenciaArs: Number(meta.transferenciaArs ?? 0),
          chequesArs: Number(meta.chequesArs ?? 0),
          financiadoArs: Number(meta.financiadoArs ?? 0),
          cuotasCantidad: Number(meta.cuotasCantidad ?? 0),
          montoCuota: Number(meta.montoCuota ?? 0),
          vendedorNombre: meta.vendedorNombre ? String(meta.vendedorNombre) : undefined,
          comisionVendedorPct: Number(meta.comisionVendedorPct ?? 0),
          comisionVendedorMonto: Number(meta.comisionVendedorMonto ?? 0),
          permuta: meta.permuta ?? null,
          notas: meta.notas ? String(meta.notas) : undefined,
          createdAt: mov.createdAt.toISOString(),
        })
      } else if (mov.categoria === "consulta_lead") {
        const vencido =
          Boolean(mov.venceEn) &&
          new Date(mov.venceEn!).getTime() < nowMs &&
          mov.estado !== "cerrado" &&
          mov.estado !== "perdido"

        if (vid > 0 && mov.estado !== "perdido") {
          consultasCountByVehiculo.set(vid, (consultasCountByVehiculo.get(vid) ?? 0) + 1)
        }

        consultas.push({
          id: mov.id,
          vehiculoId: vid || null,
          vehiculoLabel: meta.vehiculoLabel ? String(meta.vehiculoLabel) : undefined,
          nombre: mov.titulo,
          telefono: meta.telefono ? String(meta.telefono) : undefined,
          email: meta.email ? String(meta.email) : undefined,
          canal: String(meta.canal ?? "whatsapp"),
          vendedorAsignado: meta.vendedorAsignado ? String(meta.vendedorAsignado) : undefined,
          estado: mov.estado,
          ofertaMonto: Number(mov.monto || 0),
          proximoSeguimiento: mov.venceEn ? mov.venceEn.toISOString().slice(0, 10) : undefined,
          seguimientoVencido: vencido,
          notas: meta.notas ? String(meta.notas) : undefined,
          createdAt: mov.createdAt.toISOString(),
        })
      }
    }

    // Ordenar alertas vencidas primero en CRM Lucy
    consultas.sort((a, b) => Number(Boolean(b.seguimientoVencido)) - Number(Boolean(a.seguimientoVencido)))

    const vehiculos = vehiculosRaw.map((v) => {
      const ficha = fichaByVehiculo.get(v.id)?.meta ?? normalizeFichaMeta(v.id)
      const gastosUnidad = gastosByVehiculo.get(v.id) ?? []
      const gastosTotal = gastosUnidad.reduce((acc, g) => acc + Number(g.monto || 0), 0)
      const precioToma = Number(v.precioToma || 0)
      const precioVenta = Number(v.precioVenta || 0)
      const margen = calcularMargenUnidad({ precioToma, precioVenta, gastosTotal })
      const stockTime = calcularDiasEnStock(v.createdAt)
      const legajoScore = calcularLegajoScore(ficha.legajo)

      return {
        id: v.id,
        patente: v.patente,
        marca: v.marca,
        modelo: v.modelo,
        anio: v.anio,
        kilometros: v.kilometros,
        estado: v.estado,
        precioToma,
        precioVenta,
        consignacion: v.consignacion,
        observaciones: v.observaciones,
        createdAt: v.createdAt.toISOString(),
        ficha,
        gastos: gastosUnidad,
        gastosTotal,
        costoTotal: margen.costoTotal,
        margenNeto: margen.margenNeto,
        margenPct: margen.margenPct,
        diasEnStock: stockTime.dias,
        alertaInmovilizado: stockTime.alertaInmovilizado && v.estado !== "vendido",
        legajoScore,
        consultasCount: consultasCountByVehiculo.get(v.id) ?? 0,
        meli: ficha.meli ?? null,
      }
    })

    const noVendidos = vehiculos.filter((v) => v.estado !== "vendido")
    const kpis = {
      unidadesSalon: vehiculos.filter((v) => v.estado === "salon").length,
      unidadesTotalStock: noVendidos.length,
      capitalInmovilizadoArs: noVendidos
        .filter((v) => !v.consignacion && v.ficha.moneda !== "USD")
        .reduce((acc, v) => acc + v.precioToma + v.gastosTotal, 0),
      capitalInmovilizadoUsd: noVendidos
        .filter((v) => !v.consignacion && v.ficha.moneda === "USD")
        .reduce((acc, v) => acc + Number(v.ficha.precioTomaUsd ?? v.precioToma), 0),
      gastosAlistamiento: noVendidos.reduce((acc, v) => acc + v.gastosTotal, 0),
      margenNetoProyectado: noVendidos.reduce((acc, v) => acc + v.margenNeto, 0),
      publicadosMeli: vehiculos.filter((v) => v.meli?.itemId && v.meli?.status === "active").length,
      consultasPendientes: consultas.filter((c) => c.estado !== "cerrado" && c.estado !== "perdido").length,
      tramitesPendientes: noVendidos.filter((v) => v.legajoScore.completos < 8).length,
    }

    return {
      empresa,
      meliConectado: Boolean(mlCreds.credenciales?.accessToken && mlCreds.credenciales?.sellerId),
      kpis,
      vehiculos,
      operaciones,
      gastos,
      consultas,
    }
  }

  async upsertFichaVehiculo(
    empresaId: number,
    vehiculoId: number,
    patch: Partial<FichaVehiculoMeta>,
  ): Promise<FichaVehiculoMeta> {
    const vehiculo = await prisma.vehiculoConcesionaria.findFirst({
      where: { id: vehiculoId, empresaId },
      select: { id: true, patente: true },
    })
    if (!vehiculo) {
      throw new ConcesionariaError("Vehículo no encontrado en esta empresa", 404, "VEHICULO_NO_ENCONTRADO")
    }

    const existentes = await prisma.nicheMovimiento.findMany({
      where: { empresaId, appSku: CONCESIONARIA_SKU, categoria: "ficha_vehiculo" },
    })
    const existing = existentes.find((m) => Number((m.metadata as Record<string, unknown> | null)?.vehiculoId) === vehiculoId)
    const prevMeta = normalizeFichaMeta(vehiculoId, (existing?.metadata as Partial<FichaVehiculoMeta> | null) ?? undefined)

    const merged: FichaVehiculoMeta = normalizeFichaMeta(vehiculoId, {
      ...prevMeta,
      ...patch,
      vehiculoId,
      legajo: {
        ...prevMeta.legajo,
        ...(patch.legajo ?? {}),
      },
      meli: patch.meli !== undefined ? { ...(prevMeta.meli ?? {}), ...patch.meli } : prevMeta.meli,
    })

    if (existing) {
      await prisma.nicheMovimiento.update({
        where: { id: existing.id },
        data: {
          titulo: `Ficha ${vehiculo.patente}`,
          metadata: merged as unknown as Record<string, never>,
        },
      })
    } else {
      await prisma.nicheMovimiento.create({
        data: {
          empresaId,
          appSku: CONCESIONARIA_SKU,
          categoria: "ficha_vehiculo",
          titulo: `Ficha ${vehiculo.patente}`,
          monto: 0,
          estado: "activo",
          metadata: merged as unknown as Record<string, never>,
        },
      })
    }

    return merged
  }

  async agregarGastoUnidad(empresaId: number, input: GastoUnidadInput) {
    if (!input.concepto?.trim()) {
      throw new ConcesionariaError("Indicá el concepto del gasto", 400, "CONCEPTO_REQUERIDO")
    }
    const monto = Number(input.monto)
    if (!Number.isFinite(monto) || monto <= 0) {
      throw new ConcesionariaError("El monto del gasto debe ser mayor a cero", 400, "MONTO_INVALIDO")
    }

    const vehiculo = await prisma.vehiculoConcesionaria.findFirst({
      where: { id: input.vehiculoId, empresaId },
      select: { id: true, patente: true },
    })
    if (!vehiculo) {
      throw new ConcesionariaError("Vehículo no encontrado", 404, "VEHICULO_NO_ENCONTRADO")
    }

    const mov = await prisma.nicheMovimiento.create({
      data: {
        empresaId,
        appSku: CONCESIONARIA_SKU,
        categoria: "gasto_unidad",
        titulo: `${input.concepto.trim()} (${vehiculo.patente})`,
        monto,
        estado: "registrado",
        metadata: {
          vehiculoId: vehiculo.id,
          patente: vehiculo.patente,
          rubroGasto: input.rubroGasto || "Mecánica",
          moneda: input.moneda === "USD" ? "USD" : "ARS",
          fecha: input.fecha || new Date().toISOString().slice(0, 10),
          comprobante: input.comprobante,
        },
      },
    })

    return mov
  }

  async eliminarGastoUnidad(empresaId: number, gastoId: number) {
    const mov = await prisma.nicheMovimiento.findFirst({
      where: { id: gastoId, empresaId, appSku: CONCESIONARIA_SKU, categoria: "gasto_unidad" },
    })
    if (!mov) {
      throw new ConcesionariaError("Gasto no encontrado", 404, "GASTO_NO_ENCONTRADO")
    }
    await prisma.nicheMovimiento.delete({ where: { id: mov.id } })
    return { deleted: true }
  }

  async crearConsultaLead(empresaId: number, input: ConsultaLeadInput) {
    if (!input.nombre?.trim()) {
      throw new ConcesionariaError("El nombre del interesado es obligatorio", 400, "NOMBRE_REQUERIDO")
    }

    let vehiculoLabel: string | undefined
    if (input.vehiculoId) {
      const v = await prisma.vehiculoConcesionaria.findFirst({
        where: { id: input.vehiculoId, empresaId },
        select: { marca: true, modelo: true, anio: true, patente: true },
      })
      if (v) {
        vehiculoLabel = `${v.marca} ${v.modelo} ${v.anio} (${v.patente})`
      }
    }

    const mov = await prisma.nicheMovimiento.create({
      data: {
        empresaId,
        appSku: CONCESIONARIA_SKU,
        categoria: "consulta_lead",
        titulo: input.nombre.trim(),
        monto: Number(input.ofertaMonto || 0),
        estado: input.estado || "nuevo",
        venceEn: input.proximoSeguimiento ? new Date(input.proximoSeguimiento) : undefined,
        metadata: {
          vehiculoId: input.vehiculoId ?? null,
          vehiculoLabel,
          telefono: input.telefono,
          email: input.email,
          canal: input.canal || "whatsapp",
          vendedorAsignado: input.vendedorAsignado,
          notas: input.notas,
        },
      },
    })

    return mov
  }

  async actualizarConsultaLead(
    empresaId: number,
    leadId: number,
    patch: Partial<ConsultaLeadInput>,
  ) {
    const existing = await prisma.nicheMovimiento.findFirst({
      where: { id: leadId, empresaId, appSku: CONCESIONARIA_SKU, categoria: "consulta_lead" },
    })
    if (!existing) {
      throw new ConcesionariaError("Consulta no encontrada", 404, "CONSULTA_NO_ENCONTRADA")
    }
    const prevMeta = (existing.metadata as Record<string, unknown> | null) ?? {}
    return prisma.nicheMovimiento.update({
      where: { id: existing.id },
      data: {
        estado: patch.estado ?? existing.estado,
        monto: patch.ofertaMonto !== undefined ? Number(patch.ofertaMonto) : existing.monto,
        venceEn:
          patch.proximoSeguimiento !== undefined
            ? patch.proximoSeguimiento
              ? new Date(patch.proximoSeguimiento)
              : null
            : existing.venceEn,
        metadata: {
          ...prevMeta,
          ...(patch.vendedorAsignado !== undefined ? { vendedorAsignado: patch.vendedorAsignado } : {}),
          ...(patch.notas !== undefined ? { notas: patch.notas } : {}),
        },
      },
    })
  }

  async registrarOperacion(empresaId: number, input: OperacionVentaInput) {
    if (!input.compradorNombre?.trim()) {
      throw new ConcesionariaError("Indicá el nombre del comprador", 400, "COMPRADOR_REQUERIDO")
    }
    const precioCierre = Number(input.precioCierre)
    if (!Number.isFinite(precioCierre) || precioCierre <= 0) {
      throw new ConcesionariaError("Indicá un precio de cierre válido", 400, "PRECIO_INVALIDO")
    }

    const vehiculo = await prisma.vehiculoConcesionaria.findFirst({
      where: { id: input.vehiculoId, empresaId },
    })
    if (!vehiculo) {
      throw new ConcesionariaError("Vehículo no encontrado", 404, "VEHICULO_NO_ENCONTRADO")
    }

    const comisionPct = Number(input.comisionVendedorPct || 0)
    const comisionVendedorMonto =
      comisionPct > 0 ? Math.round((precioCierre * comisionPct) / 100) : 0

    let permutaRegistrada: Record<string, unknown> | null = null
    if (input.tipo === "venta" && input.permuta?.patente?.trim()) {
      const patentePermuta = input.permuta.patente.toUpperCase().trim()
      const yaExiste = await prisma.vehiculoConcesionaria.findFirst({
        where: { empresaId, patente: patentePermuta },
        select: { id: true },
      })
      if (yaExiste) {
        permutaRegistrada = {
          patente: patentePermuta,
          marca: input.permuta.marca,
          modelo: input.permuta.modelo,
          anio: input.permuta.anio,
          valorToma: Number(input.permuta.valorToma || 0),
          vehiculoId: yaExiste.id,
          permutaExistente: true,
        }
      } else {
        const nuevaPermuta = await prisma.vehiculoConcesionaria.create({
          data: {
            empresaId,
            patente: patentePermuta,
            marca: input.permuta.marca,
            modelo: input.permuta.modelo,
            anio: Number(input.permuta.anio),
            kilometros: Number(input.permuta.kilometros || 0),
            estado: "preparacion",
            precioToma: Number(input.permuta.valorToma || 0),
            precioVenta: Math.round(Number(input.permuta.valorToma || 0) * 1.18),
            consignacion: false,
            observaciones: `Tomado en permuta por ${vehiculo.marca} ${vehiculo.modelo} (${vehiculo.patente})`,
          },
        })
        permutaRegistrada = {
          patente: nuevaPermuta.patente,
          marca: nuevaPermuta.marca,
          modelo: nuevaPermuta.modelo,
          anio: nuevaPermuta.anio,
          valorToma: Number(input.permuta.valorToma || 0),
          vehiculoId: nuevaPermuta.id,
          permutaExistente: false,
        }
      }
    }

    const vehiculoLabel = `${vehiculo.marca} ${vehiculo.modelo} ${vehiculo.anio} (${vehiculo.patente})`
    const operacion = await prisma.nicheMovimiento.create({
      data: {
        empresaId,
        appSku: CONCESIONARIA_SKU,
        categoria: "operacion_venta",
        clienteId: input.clienteId ?? null,
        titulo: `${input.tipo === "venta" ? "Venta" : "Reserva"} · ${vehiculoLabel}`,
        monto: precioCierre,
        estado: input.tipo === "venta" ? "cerrada" : "reserva",
        venceEn: input.venceReserva ? new Date(input.venceReserva) : undefined,
        metadata: {
          vehiculoId: vehiculo.id,
          vehiculoLabel,
          patente: vehiculo.patente,
          tipo: input.tipo,
          compradorNombre: input.compradorNombre.trim(),
          compradorDni: input.compradorDni,
          compradorTelefono: input.compradorTelefono,
          moneda: input.moneda === "USD" ? "USD" : "ARS",
          senaMonto: Number(input.senaMonto || 0),
          efectivoUsd: Number(input.efectivoUsd || 0),
          efectivoArs: Number(input.efectivoArs || 0),
          transferenciaArs: Number(input.transferenciaArs || 0),
          chequesArs: Number(input.chequesArs || 0),
          financiadoArs: Number(input.financiadoArs || 0),
          cuotasCantidad: Number(input.cuotasCantidad || 0),
          montoCuota: Number(input.montoCuota || 0),
          vendedorNombre: input.vendedorNombre,
          comisionVendedorPct: comisionPct,
          comisionVendedorMonto,
          permuta: permutaRegistrada as Prisma.InputJsonValue | null,
          notas: input.notas,
        } as Prisma.InputJsonValue,
      },
    })

    await prisma.vehiculoConcesionaria.update({
      where: { id: vehiculo.id },
      data: { estado: input.tipo === "venta" ? "vendido" : "reservado" },
    })

    // Si el vehículo se vendió y estaba publicado en MeLi Autos, pausar aviso best-effort
    if (input.tipo === "venta") {
      try {
        const { cambiarEstadoPublicacionMeli } = await import("./meli-autos-service")
        const fichas = await prisma.nicheMovimiento.findMany({
          where: { empresaId, appSku: CONCESIONARIA_SKU, categoria: "ficha_vehiculo" },
        })
        const fichaMov = fichas.find(
          (m) => Number((m.metadata as Record<string, unknown> | null)?.vehiculoId) === vehiculo.id,
        )
        const meliMeta = (fichaMov?.metadata as Partial<FichaVehiculoMeta> | null)?.meli
        if (meliMeta?.itemId && meliMeta.status === "active") {
          await cambiarEstadoPublicacionMeli(empresaId, vehiculo.id, "paused")
        }
      } catch {
        /* best-effort: no bloquear cierre comercial si ML falla */
      }
    }

    return { operacion, permuta: permutaRegistrada }
  }

  async listarRedB2BColegas(empresaIdActual: number) {
    const fichasColegas = await prisma.nicheMovimiento.findMany({
      where: {
        appSku: CONCESIONARIA_SKU,
        categoria: "ficha_vehiculo",
        empresaId: { not: empresaIdActual },
      },
      orderBy: { updatedAt: "desc" },
      take: 120,
    })

    const compartidas = fichasColegas.filter(
      (f) => Boolean((f.metadata as Partial<FichaVehiculoMeta> | null)?.compartirRedB2B),
    )
    if (compartidas.length === 0) return []

    const vehiculoIds = compartidas
      .map((f) => Number((f.metadata as Record<string, unknown> | null)?.vehiculoId))
      .filter((id) => id > 0)
    const empresaIds = [...new Set(compartidas.map((f) => f.empresaId))]

    const [vehiculos, empresas] = await Promise.all([
      prisma.vehiculoConcesionaria.findMany({
        where: { id: { in: vehiculoIds }, estado: "salon", activo: true },
      }),
      prisma.empresa.findMany({
        where: { id: { in: empresaIds } },
        select: { id: true, nombre: true, telefono: true, direccion: true },
      }),
    ])

    const vehiculoMap = new Map(vehiculos.map((v) => [v.id, v]))
    const empresaMap = new Map(empresas.map((e) => [e.id, e]))

    return compartidas
      .map((f) => {
        const meta = normalizeFichaMeta(
          Number((f.metadata as Record<string, unknown> | null)?.vehiculoId || 0),
          f.metadata as Partial<FichaVehiculoMeta>,
        )
        const v = vehiculoMap.get(meta.vehiculoId)
        const emp = empresaMap.get(f.empresaId)
        if (!v || !emp) return null

        return {
          vehiculoId: v.id,
          agenciaId: emp.id,
          agenciaNombre: emp.nombre,
          agenciaTelefono: emp.telefono,
          agenciaDireccion: emp.direccion,
          marca: v.marca,
          modelo: v.modelo,
          version: meta.version,
          anio: v.anio,
          kilometros: v.kilometros,
          combustible: meta.combustible,
          transmision: meta.transmision,
          moneda: meta.moneda,
          precioPublico: Number(meta.moneda === "USD" ? meta.precioVentaUsd ?? v.precioVenta : v.precioVenta),
          precioColega: meta.precioColega ?? null,
          fotos: meta.fotos ?? [],
          whatsappUrl: buildWhatsAppFichaUrl({
            telefono: emp.telefono,
            agenciaNombre: emp.nombre,
            vehiculo: {
              marca: v.marca,
              modelo: v.modelo,
              anio: v.anio,
              kilometros: v.kilometros,
              precioVenta: Number(v.precioVenta),
            },
            ficha: meta,
          }),
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
  }
}

export const concesionariaService = new ConcesionariaService()
