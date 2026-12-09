/**
 * G-01 — Modelo de los documentos legales de concesionaria (puro, sin DB):
 *   · Contrato de consignación
 *   · Boleto de compraventa
 * Se arma un modelo estructurado y después se renderiza a PDF (documentos-legales-pdf.tsx).
 * Lo que falta cargar NO se inventa: se marca "(completar)" y se lista en `alertas`.
 */
import type { FichaVehiculoMeta, LegajoAutomotor } from "./concesionaria-service"
import { calcularLiquidacionConsignacion } from "./infoauto-grid"

export const LEGAJO_ITEMS: ReadonlyArray<{ key: keyof LegajoAutomotor; label: string }> = [
  { key: "tiene08Firmado", label: "Formulario 08 firmado" },
  { key: "tieneTitulo", label: "Título del automotor" },
  { key: "tieneCedula", label: "Cédula verde / azul" },
  { key: "tieneInformeDominio", label: "Informe de dominio" },
  { key: "tieneVerificacionPolicial", label: "Verificación policial" },
  { key: "tieneLibreDeudaMultas", label: "Libre deuda de multas" },
  { key: "tieneLibreDeudaPatentes", label: "Libre deuda de patentes" },
  { key: "tieneVtv", label: "VTV vigente" },
]

export const FALTA = "(completar)"

export interface LegajoDetalle {
  items: Array<{ label: string; ok: boolean }>
  faltantes: string[]
}

export function legajoDetalle(legajo?: Partial<LegajoAutomotor> | null): LegajoDetalle {
  const items = LEGAJO_ITEMS.map((i) => ({ label: i.label, ok: Boolean(legajo?.[i.key]) }))
  return { items, faltantes: items.filter((i) => !i.ok).map((i) => i.label) }
}

export interface AgenciaDoc {
  razonSocial: string
  cuit: string
  direccion?: string | null
  telefono?: string | null
  condicionIva?: string | null
}

export interface VehiculoDoc {
  patente: string
  marca: string
  modelo: string
  anio: number
  kilometros: number
  precioVenta: number
}

export interface OperacionDoc {
  id: number
  tipo: string
  compradorNombre: string
  compradorDni?: string
  compradorTelefono?: string
  moneda: "ARS" | "USD"
  precioCierre: number
  senaMonto: number
  efectivoUsd: number
  efectivoArs: number
  transferenciaArs: number
  chequesArs: number
  financiadoArs: number
  cuotasCantidad: number
  montoCuota: number
  vendedorNombre?: string
  permuta?: { patente: string; marca: string; modelo: string; anio: number; valorToma: number } | null
  notas?: string
  createdAt: string
}

export interface TipoCambioDoc {
  valor: number
  fecha: string
  fuente: string
}

export interface DocLinea {
  label: string
  value: string
}

export interface DocumentoModel {
  tipo: "consignacion" | "boleto"
  titulo: string
  emitidoEn: string
  agencia: AgenciaDoc
  secciones: Array<{ titulo: string; lineas: DocLinea[] }>
  legajo: LegajoDetalle
  alertas: string[]
  firmas: string[]
  nota: string
}

export const NOTA_PLANTILLA =
  "Modelo de plantilla generado por el sistema: debe ser revisado por un asesor legal/escribano antes de su uso comercial."

const num = (n: unknown) => Number(n ?? 0) || 0

export function fmtMonto(n: number, moneda: "ARS" | "USD" = "ARS"): string {
  return moneda === "USD"
    ? `USD ${num(n).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`
    : `$ ${num(n).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`
}

const txt = (v?: string | null) => (v && v.trim() ? v.trim() : FALTA)
const fechaAr = (d: Date | string) => new Date(d).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })

function lineasUnidad(v: VehiculoDoc, f: FichaVehiculoMeta): DocLinea[] {
  return [
    { label: "Dominio (patente)", value: v.patente },
    { label: "Marca / modelo", value: `${v.marca} ${v.modelo}${f.version ? ` ${f.version}` : ""}` },
    { label: "Año", value: String(v.anio) },
    { label: "Kilometraje", value: `${num(v.kilometros).toLocaleString("es-AR")} km` },
    { label: "Color", value: txt(f.color) },
    { label: "N° de motor", value: txt(f.motor) },
    { label: "N° de chasis", value: txt(f.chasis) },
  ]
}

function lineasAgencia(a: AgenciaDoc): DocLinea[] {
  return [
    { label: "Razón social", value: a.razonSocial },
    { label: "CUIT", value: a.cuit },
    { label: "Domicilio", value: txt(a.direccion) },
    ...(a.telefono ? [{ label: "Teléfono", value: a.telefono }] : []),
  ]
}

function alertasUnidad(f: FichaVehiculoMeta, legajo: LegajoDetalle): string[] {
  const out: string[] = []
  if (!f.motor?.trim()) out.push("Falta el N° de motor")
  if (!f.chasis?.trim()) out.push("Falta el N° de chasis")
  if (legajo.faltantes.length > 0) {
    out.push(`Legajo incompleto — faltan: ${legajo.faltantes.join(", ")}`)
  }
  return out
}

const GASTOS_LABEL: Record<string, string> = {
  consignante: "A cargo del consignante",
  agencia: "A cargo de la agencia",
  compartidos: "Compartidos entre consignante y agencia",
}

export function armarContratoConsignacion(input: {
  agencia: AgenciaDoc
  vehiculo: VehiculoDoc
  ficha: FichaVehiculoMeta
  emitidoEn: Date
}): DocumentoModel {
  const { agencia, vehiculo, ficha } = input
  const moneda = ficha.moneda === "USD" ? "USD" : "ARS"
  const precioVenta = moneda === "USD" ? (ficha.precioVentaUsd ?? vehiculo.precioVenta) : vehiculo.precioVenta
  const legajo = legajoDetalle(ficha.legajo)

  const alertas: string[] = []
  if (!ficha.consignanteNombre?.trim()) alertas.push("Faltan los datos del consignante (nombre)")
  if (!ficha.consignanteDni?.trim()) alertas.push("Falta el DNI/CUIT del consignante")
  if (ficha.comisionPct == null && ficha.comisionFija == null) alertas.push("No hay comisión de la agencia definida")
  if (ficha.precioMinimo == null) alertas.push("No hay precio mínimo autorizado definido")
  if (ficha.consignacionPlazoDias == null) alertas.push("No hay plazo de consignación definido")
  alertas.push(...alertasUnidad(ficha, legajo))

  const condiciones: DocLinea[] = [
    {
      label: "Plazo de consignación",
      value:
        ficha.consignacionPlazoDias != null
          ? `${ficha.consignacionPlazoDias} días corridos desde ${fechaAr(input.emitidoEn)}`
          : FALTA,
    },
    { label: "Precio de venta publicado", value: fmtMonto(precioVenta, moneda) },
    {
      label: "Precio mínimo autorizado",
      value: ficha.precioMinimo != null ? fmtMonto(ficha.precioMinimo, moneda) : FALTA,
    },
    {
      label: "Comisión de la agencia",
      value:
        ficha.comisionPct != null || ficha.comisionFija != null
          ? [
              ficha.comisionPct != null ? `${ficha.comisionPct}% sobre el precio final de venta` : null,
              ficha.comisionFija ? `más ${fmtMonto(ficha.comisionFija, moneda)} fijos` : null,
            ]
              .filter(Boolean)
              .join(" ")
          : FALTA,
    },
    {
      label: "Gastos de alistamiento / gestoría",
      value: ficha.gastosACargo ? GASTOS_LABEL[ficha.gastosACargo] : FALTA,
    },
  ]

  if (ficha.precioMinimo != null && (ficha.comisionPct != null || ficha.comisionFija != null)) {
    const liq = calcularLiquidacionConsignacion({
      precioVenta: ficha.precioMinimo,
      comisionPct: ficha.comisionPct ?? 0,
      comisionFija: ficha.comisionFija,
      gastosUnidad: 0,
    })
    condiciones.push({
      label: "Liquidación estimada al precio mínimo",
      value: `comisión ${fmtMonto(liq.comisionAgencia, moneda)} · neto al consignante ${fmtMonto(liq.netoConsignante, moneda)} (antes de gastos)`,
    })
  }
  condiciones.push({
    label: "Venta por encima del mínimo",
    value: "La comisión se calcula sobre el precio final de venta.",
  })

  return {
    tipo: "consignacion",
    titulo: "CONTRATO DE CONSIGNACIÓN DE VEHÍCULO",
    emitidoEn: input.emitidoEn.toISOString(),
    agencia,
    secciones: [
      { titulo: "Consignatario (agencia)", lineas: lineasAgencia(agencia) },
      {
        titulo: "Consignante (propietario)",
        lineas: [
          { label: "Nombre y apellido", value: txt(ficha.consignanteNombre) },
          { label: "DNI / CUIT", value: txt(ficha.consignanteDni) },
          { label: "Teléfono", value: txt(ficha.consignanteTelefono) },
        ],
      },
      { titulo: "Unidad consignada", lineas: lineasUnidad(vehiculo, ficha) },
      { titulo: "Condiciones", lineas: condiciones },
    ],
    legajo,
    alertas,
    firmas: [`Consignante: ${ficha.consignanteNombre?.trim() || "—"}`, `Agencia: ${agencia.razonSocial}`],
    nota: NOTA_PLANTILLA,
  }
}

export function armarBoleto(input: {
  agencia: AgenciaDoc
  vehiculo: VehiculoDoc
  ficha: FichaVehiculoMeta
  consignacion: boolean
  operacion: OperacionDoc
  tipoCambio: TipoCambioDoc | null
  emitidoEn: Date
}): DocumentoModel {
  const { agencia, vehiculo, ficha, operacion: op } = input
  const legajo = legajoDetalle(ficha.legajo)

  const alertas: string[] = []
  if (!op.compradorDni?.trim()) alertas.push("Falta el DNI/CUIT del comprador")
  if (input.consignacion && !ficha.consignanteNombre?.trim()) alertas.push("Faltan los datos del consignante (vendedor)")
  if (input.consignacion && !ficha.consignanteDni?.trim()) alertas.push("Falta el DNI/CUIT del consignante (vendedor)")
  if (op.moneda === "USD" && !input.tipoCambio) {
    alertas.push("Operación en USD sin tipo de cambio de referencia disponible: acordar y completar a mano")
  }
  alertas.push(...alertasUnidad(ficha, legajo))

  const vendedor: DocLinea[] = input.consignacion
    ? [
        { label: "Vendedor (propietario)", value: txt(ficha.consignanteNombre) },
        { label: "DNI / CUIT", value: txt(ficha.consignanteDni) },
        { label: "Interviene como consignatario", value: `${agencia.razonSocial} (CUIT ${agencia.cuit})` },
      ]
    : lineasAgencia(agencia)

  const precio: DocLinea[] = [{ label: "Precio acordado", value: fmtMonto(op.precioCierre, op.moneda) }]
  if (op.moneda === "USD") {
    if (input.tipoCambio) {
      precio.push({
        label: "Tipo de cambio de referencia",
        value: `$ ${input.tipoCambio.valor.toLocaleString("es-AR", { maximumFractionDigits: 2 })} por USD (dólar oficial venta, ${fechaAr(input.tipoCambio.fecha)}, ${input.tipoCambio.fuente})`,
      })
      precio.push({
        label: "Equivalente en pesos (referencia)",
        value: fmtMonto(op.precioCierre * input.tipoCambio.valor, "ARS"),
      })
    } else {
      precio.push({ label: "Tipo de cambio", value: FALTA })
    }
  }
  if (op.senaMonto > 0) precio.push({ label: "Seña entregada", value: fmtMonto(op.senaMonto, op.moneda) })
  if (op.efectivoUsd > 0) precio.push({ label: "Efectivo USD", value: fmtMonto(op.efectivoUsd, "USD") })
  if (op.efectivoArs > 0) precio.push({ label: "Efectivo ARS", value: fmtMonto(op.efectivoArs, "ARS") })
  if (op.transferenciaArs > 0) precio.push({ label: "Transferencia ARS", value: fmtMonto(op.transferenciaArs, "ARS") })
  if (op.chequesArs > 0) precio.push({ label: "Cheques ARS", value: fmtMonto(op.chequesArs, "ARS") })
  if (op.financiadoArs > 0) {
    precio.push({
      label: "Financiado",
      value:
        fmtMonto(op.financiadoArs, "ARS") +
        (op.cuotasCantidad > 0 ? ` en ${op.cuotasCantidad} cuotas de ${fmtMonto(op.montoCuota, "ARS")}` : ""),
    })
  }
  if (op.permuta) {
    precio.push({
      label: "Permuta tomada",
      value: `${op.permuta.marca} ${op.permuta.modelo} ${op.permuta.anio} (${op.permuta.patente}) — toma ${fmtMonto(op.permuta.valorToma, "ARS")}`,
    })
  }
  if (op.notas?.trim()) precio.push({ label: "Condiciones / notas", value: op.notas.trim() })

  return {
    tipo: "boleto",
    titulo: "BOLETO DE COMPRAVENTA DE VEHÍCULO",
    emitidoEn: input.emitidoEn.toISOString(),
    agencia,
    secciones: [
      { titulo: "Vendedor", lineas: vendedor },
      {
        titulo: "Comprador",
        lineas: [
          { label: "Nombre y apellido", value: txt(op.compradorNombre) },
          { label: "DNI / CUIT", value: txt(op.compradorDni) },
          { label: "Teléfono", value: txt(op.compradorTelefono) },
        ],
      },
      { titulo: "Unidad", lineas: lineasUnidad(vehiculo, ficha) },
      { titulo: `Precio y forma de pago (operación #${op.id})`, lineas: precio },
    ],
    legajo,
    alertas,
    firmas: [
      `Vendedor: ${input.consignacion ? ficha.consignanteNombre?.trim() || "—" : op.vendedorNombre || agencia.razonSocial}`,
      `Comprador: ${op.compradorNombre || "—"}`,
    ],
    nota: NOTA_PLANTILLA,
  }
}

/** Link wa.me con mensaje armado (mismo criterio de teléfono que buildWhatsAppFichaUrl: solo dígitos). */
export function buildWhatsAppDocumentoUrl(params: { telefono?: string | null; texto: string }): string {
  const digits = (params.telefono ?? "").replace(/\D/g, "")
  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/"
  return `${base}?text=${encodeURIComponent(params.texto)}`
}
