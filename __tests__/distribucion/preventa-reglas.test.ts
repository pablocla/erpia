import { describe, expect, it } from "vitest"
import {
  evaluarLimiteCredito,
  precioDeLista,
  sumarDeudaAbierta,
} from "@/lib/distribucion/preventa-reglas"

describe("sumarDeudaAbierta", () => {
  it("suma pendiente, parcial y vencida, e ignora pagada e incobrable", () => {
    expect(
      sumarDeudaAbierta([
        { saldo: 10, estado: "pendiente" },
        { saldo: 5.5, estado: "parcial" },
        { saldo: 7, estado: "vencida" },
        { saldo: 100, estado: "pagada" },
        { saldo: 50, estado: "incobrable" },
      ]),
    ).toBe(22.5)
  })
})

describe("evaluarLimiteCredito", () => {
  it("bloquea cuando deuda + pedido supera el tope", () => {
    const r = evaluarLimiteCredito({
      limiteCredito: 1000,
      deudaAbierta: 800,
      montoPedido: 300,
    })
    expect(r).toEqual({
      permitido: false,
      nivel: "bloqueado",
      motivo: "Supera el límite de crédito",
      deuda: 800,
      pedido: 300,
      tope: 1000,
      disponible: 200,
    })
  })

  it("alerta cuando supera el 80% y todavía entra en el tope", () => {
    const r = evaluarLimiteCredito({
      limiteCredito: 1000,
      deudaAbierta: 700,
      montoPedido: 150,
    })
    expect(r.permitido).toBe(true)
    expect(r.nivel).toBe("alerta")
    expect(r.motivo).toBe("Supera el 80% del límite de crédito")
    expect(r.tope).toBe(1000)
    expect(r.deuda).toBe(700)
    expect(r.pedido).toBe(150)
  })

  it("igual al tope no bloquea; igual al 80% no alerta", () => {
    const alTope = evaluarLimiteCredito({ limiteCredito: 1000, deudaAbierta: 200, montoPedido: 800 })
    expect(alTope.permitido).toBe(true)
    expect(alTope.nivel).toBe("alerta")

    const al80 = evaluarLimiteCredito({ limiteCredito: 1000, deudaAbierta: 800, montoPedido: 0 })
    expect(al80.nivel).toBe("ok")
    expect(al80.permitido).toBe(true)
  })

  it("sin límite si el cliente está en 0 y no hay default", () => {
    expect(
      evaluarLimiteCredito({ limiteCredito: 0, deudaAbierta: 99999, montoPedido: 1 }),
    ).toEqual({ permitido: true, nivel: "sin_limite" })
    expect(
      evaluarLimiteCredito({ limiteCredito: null, deudaAbierta: 10, montoPedido: 10 }),
    ).toEqual({ permitido: true, nivel: "sin_limite" })
  })

  it("usa limiteDefault cuando el cliente está en 0", () => {
    const r = evaluarLimiteCredito({
      limiteCredito: 0,
      limiteDefault: 500,
      deudaAbierta: 400,
      montoPedido: 150,
    })
    expect(r.permitido).toBe(false)
    expect(r.nivel).toBe("bloqueado")
    expect(r.tope).toBe(500)
    expect(r.disponible).toBe(100)
  })

  it("el límite propio positivo gana sobre el default", () => {
    const r = evaluarLimiteCredito({
      limiteCredito: 100,
      limiteDefault: 999999,
      deudaAbierta: 90,
      montoPedido: 20,
    })
    expect(r.tope).toBe(100)
    expect(r.nivel).toBe("bloqueado")
  })
})

describe("precioDeLista", () => {
  it("usa el precio de lista y después el descuento del cliente", () => {
    expect(precioDeLista({ precioBase: 999, precioLista: 200, descuentoPct: 10 })).toBe(180)
  })

  it("sin lista aplica el descuento sobre el precio base y nunca queda negativo", () => {
    expect(precioDeLista({ precioBase: 80, precioLista: null, descuentoPct: 10 })).toBe(72)
    expect(precioDeLista({ precioBase: -5, descuentoPct: 0 })).toBe(0)
    expect(precioDeLista({ precioBase: 100, precioLista: 100, descuentoPct: 150 })).toBe(0)
  })
})
