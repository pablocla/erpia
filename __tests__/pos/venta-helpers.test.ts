import { describe, it, expect } from "vitest"
import { calcularLinea, tipoCbteDesde } from "@/lib/pos/venta-helpers"
import { MAX_LIST_TAKE, resolveTake } from "@/lib/api/resolve-take"

describe("calcularLinea", () => {
  it("descompone IVA 21 con precio final", () => {
    const result = calcularLinea(121, 1, 21, 0)
    expect(result.total).toBe(121)
    expect(result.neto).toBe(100)
    expect(result.iva).toBe(21)
  })

  it("cantidad 0 deja neto, IVA y total en cero", () => {
    const result = calcularLinea(100, 0, 21, 10)
    expect(result.neto).toBe(0)
    expect(result.iva).toBe(0)
    expect(result.total).toBe(0)
  })
})

describe("tipoCbteDesde", () => {
  it("mapea los tipos conocidos", () => {
    expect(tipoCbteDesde("A")).toBe(1)
    expect(tipoCbteDesde("B")).toBe(6)
    expect(tipoCbteDesde("C")).toBe(11)
    expect(tipoCbteDesde("ticket")).toBe(6)
  })

  it("usa 6 como default", () => {
    expect(tipoCbteDesde("X")).toBe(6)
    expect(tipoCbteDesde("")).toBe(6)
    expect(tipoCbteDesde("factura")).toBe(6)
  })
})

describe("resolveTake", () => {
  it("aplica el techo 200", () => {
    expect(resolveTake(500)).toBe(200)
    expect(resolveTake(5000)).toBe(MAX_LIST_TAKE)
    expect(resolveTake("201")).toBe(200)
    expect(resolveTake(200)).toBe(200)
  })

  it("respeta un pedido menor y el fallback si no hay limite valido", () => {
    expect(resolveTake(25)).toBe(25)
    expect(resolveTake("10")).toBe(10)
    expect(resolveTake(null, 100)).toBe(100)
    expect(resolveTake(undefined)).toBe(200)
    expect(resolveTake("", 100)).toBe(100)
    expect(resolveTake(0, 100)).toBe(100)
    expect(resolveTake("no", 100)).toBe(100)
  })
})
