export type EtapaCultivo = "esqueje" | "vegetativo" | "floracion" | "secado"
export type SemaforoSala = "optimo" | "alerta" | "critico"

export interface EvaluacionAmbiente {
  semaforo: SemaforoSala
  vpdKpa: number
  recomendaciones: string[]
}

export interface LecturaAmbiente {
  tempC: number
  humedadPct: number
  co2Ppm?: number | null
  ph?: number | null
  ec?: number | null
}

interface BandaCultivo {
  temp: [number, number]
  hr: [number, number]
  vpd: [number, number]
  co2?: [number, number]
  ph?: [number, number]
  ec?: [number, number]
}

const RANGOS: Record<EtapaCultivo, BandaCultivo> = {
  esqueje: {
    temp: [22, 26],
    hr: [70, 80],
    vpd: [0.4, 0.8],
    co2: [400, 800],
    ph: [5.8, 6.2],
    ec: [0.4, 0.8],
  },
  vegetativo: {
    temp: [24, 28],
    hr: [55, 70],
    vpd: [0.8, 1.2],
    co2: [800, 1200],
    ph: [5.8, 6.2],
    ec: [1.0, 1.6],
  },
  floracion: {
    temp: [22, 26],
    hr: [45, 55],
    vpd: [1.2, 1.6],
    co2: [800, 1500],
    ph: [6.0, 6.3],
    ec: [1.4, 2.2],
  },
  secado: {
    temp: [18, 20],
    hr: [55, 65],
    vpd: [0.8, 1.2],
  },
}

const ETAPA_LABEL: Record<EtapaCultivo, string> = {
  esqueje: "esqueje",
  vegetativo: "vegetativo",
  floracion: "floración",
  secado: "secado",
}

/** Puntos de demo dentro de rango (secado queda en alerta: el VPD no llega a 0,8 con HR ≥ 55). */
export const LECTURA_DEMO: Record<
  EtapaCultivo,
  { tempC: number; humedadPct: number; co2Ppm?: number; ph?: number; ec?: number }
> = {
  esqueje: { tempC: 24, humedadPct: 72, co2Ppm: 600, ph: 6, ec: 0.6 },
  vegetativo: { tempC: 26, humedadPct: 60, co2Ppm: 1000, ph: 6, ec: 1.3 },
  floracion: { tempC: 25, humedadPct: 48, co2Ppm: 1100, ph: 6.1, ec: 1.8 },
  secado: { tempC: 20, humedadPct: 55 },
}

type Desvio = "ok" | "chico" | "grande"

/** Presión de vapor de saturación (kPa), ecuación de Tetens. */
export function svp(t: number): number {
  return 0.6108 * Math.exp((17.27 * t) / (t + 237.3))
}

export function calcularVpdKpa(tempC: number, humedadPct: number, leafOffsetC = -2): number {
  const vpd = svp(tempC + leafOffsetC) - svp(tempC) * (humedadPct / 100)
  return Math.round(Math.max(0, vpd) * 1000) / 1000
}

function fmt(valor: number, digits: number): string {
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(valor)
}

function fmtFlex(valor: number, digits: number): string {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: digits }).format(valor)
}

function desvioAbsoluto(valor: number, min: number, max: number, tolerancia: number): Desvio {
  if (valor >= min && valor <= max) return "ok"
  const dist = valor < min ? min - valor : valor - max
  return dist <= tolerancia ? "chico" : "grande"
}

function desvioRelativo(valor: number, min: number, max: number): Desvio {
  if (valor >= min && valor <= max) return "ok"
  if (valor < min) {
    const base = Math.abs(min)
    const rel = base === 0 ? Number.POSITIVE_INFINITY : (min - valor) / base
    return rel <= 0.1 ? "chico" : "grande"
  }
  const base = Math.abs(max)
  const rel = base === 0 ? Number.POSITIVE_INFINITY : (valor - max) / base
  return rel <= 0.1 ? "chico" : "grande"
}

function semaforoDe(desvios: Desvio[]): SemaforoSala {
  if (desvios.some((d) => d === "grande")) return "critico"
  if (desvios.some((d) => d === "chico")) return "alerta"
  return "optimo"
}

export function evaluarAmbienteSala(etapa: EtapaCultivo, lectura: LecturaAmbiente): EvaluacionAmbiente {
  const rango = RANGOS[etapa]
  const vpdKpa = calcularVpdKpa(lectura.tempC, lectura.humedadPct)
  const desvios: Desvio[] = []
  const recomendaciones: string[] = []

  const temp = desvioAbsoluto(lectura.tempC, rango.temp[0], rango.temp[1], 2)
  desvios.push(temp)
  if (temp !== "ok") {
    if (lectura.tempC > rango.temp[1]) {
      recomendaciones.push(
        `Bajá la temperatura a ${fmtFlex(rango.temp[1], 1)} °C o menos (ahora ${fmtFlex(lectura.tempC, 1)} °C).`,
      )
    } else {
      recomendaciones.push(
        `Subí la temperatura a ${fmtFlex(rango.temp[0], 1)} °C o más (ahora ${fmtFlex(lectura.tempC, 1)} °C).`,
      )
    }
  }

  if (etapa === "secado" && lectura.humedadPct > 65) {
    desvios.push("grande")
    recomendaciones.push("bajar humedad bajo 65% para evitar botrytis")
  } else {
    const hr = desvioAbsoluto(lectura.humedadPct, rango.hr[0], rango.hr[1], 5)
    desvios.push(hr)
    if (hr !== "ok") {
      if (lectura.humedadPct > rango.hr[1]) {
        recomendaciones.push(
          `Bajá la humedad a ${fmtFlex(rango.hr[1], 1)}% o menos (ahora ${fmtFlex(lectura.humedadPct, 1)}%).`,
        )
      } else {
        recomendaciones.push(
          `Subí la humedad a ${fmtFlex(rango.hr[0], 1)}% o más (ahora ${fmtFlex(lectura.humedadPct, 1)}%).`,
        )
      }
    }
  }

  const vpd = desvioRelativo(vpdKpa, rango.vpd[0], rango.vpd[1])
  desvios.push(vpd)
  if (vpd !== "ok") {
    if (vpdKpa > rango.vpd[1]) {
      recomendaciones.push(
        `El VPD está alto (${fmt(vpdKpa, 3)} kPa). Subí la humedad o bajá la temperatura de hoja para acercarlo a ${fmtFlex(rango.vpd[1], 1)} kPa.`,
      )
    } else {
      recomendaciones.push(
        `El VPD está bajo (${fmt(vpdKpa, 3)} kPa). Bajá un poco la humedad o subí la temperatura para llegar a ${fmtFlex(rango.vpd[0], 1)} kPa.`,
      )
    }
  }

  if (etapa !== "secado") {
    pushNutriente(desvios, recomendaciones, "CO₂", "ppm", lectura.co2Ppm, rango.co2)
    pushNutriente(desvios, recomendaciones, "pH", "", lectura.ph, rango.ph)
    pushNutriente(desvios, recomendaciones, "EC", "mS/cm", lectura.ec, rango.ec)
  }

  const semaforo = semaforoDe(desvios)
  if (semaforo === "optimo") {
    recomendaciones.push(`Ambiente en rango para ${ETAPA_LABEL[etapa]}.`)
  }

  return { semaforo, vpdKpa, recomendaciones }
}

function pushNutriente(
  desvios: Desvio[],
  recomendaciones: string[],
  nombre: string,
  unidad: string,
  valor: number | null | undefined,
  rango: [number, number] | undefined,
) {
  if (valor == null || !rango || !Number.isFinite(valor)) return
  const desvio = desvioRelativo(valor, rango[0], rango[1])
  desvios.push(desvio)
  if (desvio === "ok") return
  const sufijo = unidad ? ` ${unidad}` : ""
  if (valor > rango[1]) {
    recomendaciones.push(
      `Bajá ${nombre === "CO₂" ? "el CO₂" : nombre === "EC" ? "la EC" : "el pH"} a ${fmtFlex(rango[1], 1)}${sufijo} o menos (ahora ${fmtFlex(valor, 1)}${sufijo}).`,
    )
    return
  }
  recomendaciones.push(
    `Subí ${nombre === "CO₂" ? "el CO₂" : nombre === "EC" ? "la EC" : "el pH"} a ${fmtFlex(rango[0], 1)}${sufijo} o más (ahora ${fmtFlex(valor, 1)}${sufijo}).`,
  )
}
