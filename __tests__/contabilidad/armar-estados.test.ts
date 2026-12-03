import { describe, expect, it } from "vitest"
import { armarBalanceGeneral, armarEstadoResultados } from "@/lib/contabilidad/armar-estados"
import { periodosARegistrosSifere, generarArchivoPlanoSIFERE_CM03 } from "@/lib/impuestos/sifere-export-service"
import { balanceGeneralACsv } from "@/lib/contabilidad/informe-csv"

describe("armar estados contables", () => {
  const corte = new Date(2026, 11, 31)

  it("cuadra una venta con IVA", () => {
    const balance = armarBalanceGeneral(
      [
        { cuenta: "1.1.01 Caja", debe: 121, haber: 0 },
        { cuenta: "4.1.01 Ventas", debe: 0, haber: 100 },
        { cuenta: "2.1.01 IVA débito fiscal", debe: 0, haber: 21 },
      ],
      corte,
    )

    expect(balance.activo.total).toBe(121)
    expect(balance.pasivo.total).toBe(21)
    expect(balance.resultadoEjercicio).toBe(100)
    expect(balance.cuadra).toBe(true)
    expect(balance.activo.detalle[0].codigo).toBe("1.1.01")
  })

  it("usa el tipo del plan cuando el prefijo no alcanza", () => {
    const balance = armarBalanceGeneral(
      [
        {
          cuenta: "Caja",
          debe: 50,
          haber: 0,
          cuentaContable: { codigo: "1.1.01", nombre: "Caja", tipo: "activo", categoria: "Disponibilidades" },
        },
        {
          cuenta: "Ventas",
          debe: 0,
          haber: 50,
          cuentaContable: { codigo: "4.1.01", nombre: "Ventas", tipo: "ingreso", categoria: "Ventas" },
        },
      ],
      corte,
    )

    expect(balance.activo.detalle[0].nombre).toBe("Caja")
    expect(balance.resultadoEjercicio).toBe(50)
    expect(balance.cuadra).toBe(true)
  })

  it("arma el estado de resultados del período", () => {
    const estado = armarEstadoResultados(
      [
        { cuenta: "4.1 Ventas", debe: 0, haber: 200 },
        { cuenta: "5.1 CMV", debe: 80, haber: 0 },
      ],
      new Date(2026, 0, 1),
      corte,
    )

    expect(estado.ingresos.total).toBe(200)
    expect(estado.egresos.total).toBe(80)
    expect(estado.resultadoNeto).toBe(120)
  })

  it("exporta el balance con la sección que promete", () => {
    const balance = armarBalanceGeneral([{ cuenta: "1.1 Caja", debe: 10, haber: 0 }], corte)
    const csv = balanceGeneralACsv(balance)
    expect(csv).toContain("Activo,1.1")
    expect(csv).toContain("Cuadra")
    expect(csv).not.toContain("libro diario")
  })
})

describe("SIFERE desde períodos IIBB", () => {
  it("no inventa jurisdicciones y toma la base del período", () => {
    const { registros, sinCodigo } = periodosARegistrosSifere([
      {
        jurisdiccion: "CABA",
        baseImponible: 1000,
        alicuota: 3,
        montoDevengado: 30,
        montoPercibido: 5,
        saldo: 25,
      },
      {
        jurisdiccion: "PBA",
        baseImponible: 1000,
        alicuota: 3.5,
        montoDevengado: 35,
        montoPercibido: 0,
        saldo: 35,
      },
    ])

    expect(sinCodigo).toEqual([])
    expect(registros.map((r) => r.codigoJurisdiccion)).toEqual(["901", "902"])
    expect(registros[0].baseImponible).toBe(1000)
    expect(registros[0].impuestoDeterminado).toBe(30)
    expect(registros[0].retencionesSufridas).toBe(0)

    const txt = generarArchivoPlanoSIFERE_CM03("20-12345678-9", "202603", registros)
    expect(txt).toContain("20123456789202603901")
    expect(txt).not.toContain("1500000")
  })

  it("marca jurisdicción desconocida y no la mete en el archivo", () => {
    const { registros, sinCodigo } = periodosARegistrosSifere([
      {
        jurisdiccion: "MARTE",
        baseImponible: 10,
        alicuota: 1,
        montoDevengado: 1,
        montoPercibido: 0,
        saldo: 1,
      },
    ])
    expect(registros).toEqual([])
    expect(sinCodigo).toEqual(["MARTE"])
  })
})
