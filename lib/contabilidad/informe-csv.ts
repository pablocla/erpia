import type { BalanceGeneral, EstadoResultados, LineaEstado } from "@/lib/contabilidad/armar-estados"

function celda(value: string | number): string {
  const texto = String(value)
  if (/[",\n\r]/.test(texto)) return `"${texto.replace(/"/g, '""')}"`
  return texto
}

export function filasACsv(headers: string[], rows: (string | number)[][]): string {
  const lineas = [headers, ...rows].map((fila) => fila.map(celda).join(","))
  return `\uFEFF${lineas.join("\r\n")}`
}

function filasLado(seccion: string, lado: { detalle: LineaEstado[]; total: number }): (string | number)[][] {
  const filas = lado.detalle.map((l) => [seccion, l.codigo, l.nombre, l.saldo.toFixed(2)])
  filas.push([`Total ${seccion}`, "", "", lado.total.toFixed(2)])
  return filas
}

export function balanceGeneralACsv(balance: BalanceGeneral): string {
  const rows = [
    ...filasLado("Activo", balance.activo),
    ...filasLado("Pasivo", balance.pasivo),
    ...filasLado("Patrimonio neto", balance.patrimonioNeto),
    ["Resultado del ejercicio", "", "", balance.resultadoEjercicio.toFixed(2)],
    ["Cuadra", "", "", balance.cuadra ? "si" : "no"],
  ]
  return filasACsv(["Seccion", "Codigo", "Nombre", "Saldo"], rows)
}

export function estadoResultadosACsv(estado: EstadoResultados): string {
  const rows = [
    ...filasLado("Ingresos", estado.ingresos),
    ...filasLado("Egresos", estado.egresos),
    ["Resultado neto", "", "", estado.resultadoNeto.toFixed(2)],
  ]
  return filasACsv(["Seccion", "Codigo", "Nombre", "Saldo"], rows)
}
