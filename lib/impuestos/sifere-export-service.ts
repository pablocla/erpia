import { prisma } from "@/lib/prisma"

export interface SifereJurisdiccionRecord {
  codigoJurisdiccion: string // Ej: "901" (CABA), "902" (PBA), "904" (Córdoba), "921" (Santa Fe)
  nombreJurisdiccion: string
  coeficienteUnificado: number
  baseImponible: number
  alicuota: number
  impuestoDeterminado: number
  retencionesSufridas: number
  percepcionesSufridas: number
  saldoAFavorAnterior: number
  saldoFinal: number
}

const JURISDICCION_INTERNA: Record<string, string> = {
  CABA: "901",
  PBA: "902",
  CAT: "903",
  CBA: "904",
  COR: "904",
  CTES: "905",
  CHA: "906",
  CHU: "907",
  ER: "908",
  FOR: "909",
  JUJ: "910",
  LPA: "911",
  LR: "912",
  MZA: "913",
  MIS: "914",
  NQN: "915",
  RN: "916",
  SAL: "917",
  SJ: "918",
  SL: "919",
  SC: "920",
  SF: "921",
  SDE: "922",
  TFU: "923",
  TUC: "924",
}

export interface PeriodoSifereInput {
  jurisdiccion: string
  baseImponible: number
  alicuota: number
  montoDevengado: number
  montoPercibido: number
  saldo: number
}

export function codigoSifere(jurisdiccion: string): { codigo: string; nombre: string } | null {
  const limpia = jurisdiccion.trim().toUpperCase()
  const porNombre = JURISDICCIONES_CONVENIO.find(
    (j) => j.codigo === limpia || j.nombre.toUpperCase() === limpia,
  )
  if (porNombre) return { codigo: porNombre.codigo, nombre: porNombre.nombre }
  const codigo = JURISDICCION_INTERNA[limpia]
  if (!codigo) return null
  const oficial = JURISDICCIONES_CONVENIO.find((j) => j.codigo === codigo)
  return oficial ? { codigo: oficial.codigo, nombre: oficial.nombre } : { codigo, nombre: jurisdiccion }
}

/**
 * Arma el CM03 con los períodos IIBB guardados.
 * Retenciones: el período no las guarda, así que van en 0.
 * Coeficiente: participación de la base del período. No es el coeficiente unificado de CM05.
 */
export function periodosARegistrosSifere(periodos: PeriodoSifereInput[]): {
  registros: SifereJurisdiccionRecord[]
  sinCodigo: string[]
} {
  const sinCodigo: string[] = []
  const mapeados: { periodo: PeriodoSifereInput; codigo: string; nombre: string }[] = []
  for (const periodo of periodos) {
    const codigo = codigoSifere(periodo.jurisdiccion)
    if (!codigo) {
      sinCodigo.push(periodo.jurisdiccion)
      continue
    }
    mapeados.push({ periodo, ...codigo })
  }

  const totalBase = mapeados.reduce((s, item) => s + item.periodo.baseImponible, 0)
  const registros = mapeados.map(({ periodo, codigo, nombre }) => ({
    codigoJurisdiccion: codigo,
    nombreJurisdiccion: nombre,
    coeficienteUnificado: totalBase > 0 ? periodo.baseImponible / totalBase : 0,
    baseImponible: periodo.baseImponible,
    alicuota: periodo.alicuota,
    impuestoDeterminado: periodo.montoDevengado,
    retencionesSufridas: 0,
    percepcionesSufridas: periodo.montoPercibido,
    saldoAFavorAnterior: 0,
    saldoFinal: periodo.saldo,
  }))

  return { registros, sinCodigo }
}

export async function cargarRegistrosSifere(empresaId: number, periodo: string) {
  if (!/^\d{6}$/.test(periodo)) {
    throw new Error("Periodo invalido. Usá YYYYMM.")
  }
  const anio = Number(periodo.slice(0, 4))
  const mes = Number(periodo.slice(4, 6))
  if (mes < 1 || mes > 12) throw new Error("Mes invalido")

  const periodos = await prisma.periodoIIBB.findMany({
    where: { empresaId, mes, anio },
    orderBy: { jurisdiccion: "asc" },
  })

  return periodosARegistrosSifere(periodos)
}

export const JURISDICCIONES_CONVENIO = [
  { codigo: "901", nombre: "CABA" },
  { codigo: "902", nombre: "Buenos Aires (ARBA)" },
  { codigo: "903", nombre: "Catamarca" },
  { codigo: "904", nombre: "Córdoba" },
  { codigo: "905", nombre: "Corrientes" },
  { codigo: "906", nombre: "Chaco" },
  { codigo: "907", nombre: "Chubut" },
  { codigo: "908", nombre: "Entre Ríos" },
  { codigo: "909", nombre: "Formosa" },
  { codigo: "910", nombre: "Jujuy" },
  { codigo: "911", nombre: "La Pampa" },
  { codigo: "912", nombre: "La Rioja" },
  { codigo: "913", nombre: "Mendoza" },
  { codigo: "914", nombre: "Misiones" },
  { codigo: "915", nombre: "Neuquén" },
  { codigo: "916", nombre: "Río Negro" },
  { codigo: "917", nombre: "Salta" },
  { codigo: "918", nombre: "San Juan" },
  { codigo: "919", nombre: "San Luis" },
  { codigo: "920", nombre: "Santa Cruz" },
  { codigo: "921", nombre: "Santa Fe" },
  { codigo: "922", nombre: "Santiago del Estero" },
  { codigo: "923", nombre: "Tierra del Fuego" },
  { codigo: "924", nombre: "Tucumán" },
]

export function generarArchivoPlanoSIFERE_CM03(
  cuitEmpresa: string,
  periodo: string, // "YYYYMM"
  registros: SifereJurisdiccionRecord[],
): string {
  // Formato oficial Comarb SIFERE Web CM03:
  // CUIT (11) + Periodo (6) + CodJurisdiccion (3) + BaseImponible (12 con 2 decimales) + Alicuota (5 con 2 dec) + Impuesto (12 con 2 dec)
  const cuitClean = cuitEmpresa.replace(/\D/g, "").padStart(11, "0")
  const lines: string[] = []

  for (const reg of registros) {
    const codJur = reg.codigoJurisdiccion.padStart(3, "0")
    const baseImpStr = Math.round(reg.baseImponible * 100).toString().padStart(12, "0")
    const aliStr = Math.round(reg.alicuota * 100).toString().padStart(5, "0")
    const impStr = Math.round(reg.impuestoDeterminado * 100).toString().padStart(12, "0")
    const retStr = Math.round(reg.retencionesSufridas * 100).toString().padStart(12, "0")
    const perStr = Math.round(reg.percepcionesSufridas * 100).toString().padStart(12, "0")

    // Línea de declaración mensual por jurisdicción
    lines.push(`${cuitClean}${periodo}${codJur}${baseImpStr}${aliStr}${impStr}${retStr}${perStr}`)
  }

  return lines.join("\r\n")
}
