/**
 * Schemas zod de las rutas /api/agro/* de granos — Agro Fase 0.
 * Bodies: .strict() de las rutas /api/agro/* de granos — Agro Fase 0.
 * Un campo desconocido (p. ej. empresaId en el body) se rechaza con 400.
 */
import { z } from "zod"

const id = z.number().int().positive()
const texto = (max = 200) => z.string().trim().min(1).max(max)
const opcional = (max = 500) => z.string().trim().max(max).optional()

export const crearGranoSchema = z.object({
  codigo: texto(20),
  nombre: texto(100),
  unidad: z.string().trim().min(1).max(10).optional(),
  iva: z.number().min(0).max(100).optional(),
}).strict()

export const crearSiloSchema = z.object({
  nombre: texto(100),
  capacidadTn: z.number().positive().max(10_000_000),
  stockActualTn: z.number().min(0).optional(),
  granoId: id.optional(),
}).strict()

export const crearTicketSchema = z.object({
  tipo: z.enum(["entrada", "salida"]),
  granoId: id,
  proveedorId: id.optional(),
  siloId: id.optional(),
  patente: opcional(20),
  conductor: opcional(100),
  pesoBruto: z.number().positive().max(200_000),
  tara: z.number().min(0).max(200_000),
  humedad: z.number().min(0).max(100).optional(),
  impureza: z.number().min(0).max(100).optional(),
  proteina: z.number().min(0).max(100).optional(),
  contratoId: id.optional(),
  observaciones: opcional(2000),
  cartaPorteNumero: opcional(50),
}).strict().refine((d) => d.pesoBruto > d.tara, { message: "El peso bruto debe ser mayor que la tara", path: ["pesoBruto"] })

export const crearContratoSchema = z.object({
  tipo: z.enum(["compra", "venta"]),
  granoId: id,
  proveedorId: id.optional(),
  clienteId: id.optional(),
  campana: texto(20),
  toneladasPactadas: z.number().positive().max(10_000_000),
  precioPacto: z.number().min(0).optional(),
  moneda: z.enum(["ARS", "USD"]).optional(),
  fechaEntrega: z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), "fecha inválida").optional(),
  observaciones: opcional(2000),
}).strict()
  .refine((d) => !(d.tipo === "compra" && d.clienteId), { message: "Un contrato de compra no lleva cliente", path: ["clienteId"] })
  .refine((d) => !(d.tipo === "venta" && d.proveedorId), { message: "Un contrato de venta no lleva proveedor", path: ["proveedorId"] })

export const crearLiquidacionSchema = z.object({
  contratoId: id,
  proveedorId: id,
  campana: texto(20),
  toneladasLiquidadas: z.number().positive().max(10_000_000),
  precioUnitario: z.number().positive(),
  descuentoCalidad: z.number().min(0).optional(),
  observaciones: opcional(2000),
}).strict()

export const crearLoteSchema = z.object({
  nombre: texto(100),
  superficieHa: z.number().positive().max(1_000_000),
  geoJson: z.record(z.unknown()).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  cultivoActual: opcional(100),
  campana: opcional(20),
  renspaProductor: opcional(50),
  proveedorId: id.optional(),
}).strict()

export const guardarPrecioSchema = z.object({
  granoId: id,
  posicion: texto(50),
  precio: z.number().positive(),
  moneda: z.enum(["ARS", "USD"]),
  fuente: z.enum(["BCR", "MATBA-ROFEX", "CME", "manual"]),
  variacion: z.number().optional(),
}).strict()

const page = z.coerce.number().int().min(1).max(10_000).optional()
const limit = z.coerce.number().int().min(1).max(200).optional()
const vacioComoUndefined = (v: unknown) => (v === "" || v === null ? undefined : v)

export const listarTicketsQuery = z.object({
  page, limit,
  granoId: z.preprocess(vacioComoUndefined, z.coerce.number().int().positive().optional()),
  tipo: z.preprocess(vacioComoUndefined, z.enum(["entrada", "salida"]).optional()),
  desde: z.preprocess(vacioComoUndefined, z.string().optional()),
  hasta: z.preprocess(vacioComoUndefined, z.string().optional()),
})

const ESTADOS_CONTRATO = ["abierto", "parcial", "cerrado", "anulado"] as const

export const listarContratosQuery = z.object({
  page, limit,
  tipo: z.preprocess(vacioComoUndefined, z.enum(["compra", "venta"]).optional()),
  /** Uno o varios separados por coma: estado=abierto,parcial */
  estado: z.preprocess(vacioComoUndefined, z.string().optional())
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined))
    .refine((v) => !v || v.every((e) => (ESTADOS_CONTRATO as readonly string[]).includes(e)), "estado inválido"),
  campana: z.preprocess(vacioComoUndefined, z.string().max(20).optional()),
})

export const listarLiquidacionesQuery = z.object({
  page, limit,
  estado: z.preprocess(vacioComoUndefined, z.enum(["pendiente", "pagada", "anulada"]).optional()),
})

export const productorQuery = z.object({
  proveedorId: z.coerce.number().int().positive(),
})
