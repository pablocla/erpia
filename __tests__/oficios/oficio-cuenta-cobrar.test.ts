/**
 * G-06 — CuentaCobrar del saldo de un OficioTrabajo: creación al aprobar, idempotencia, liquidación al
 * confirmar el saldo (webhook MP / cobro manual), trabajo sin cliente y aislamiento cross-tenant.
 * Prisma en memoria: updateMany condicional atómico (equivale al row-lock del UPDATE ... WHERE).
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

type Row = Record<string, any>
const db = vi.hoisted(() => {
  const state = { oficio: [] as Row[], cc: [] as Row[], cliente: [] as Row[], caja: [] as Row[], mov: [] as Row[], mpTx: [] as Row[], nextCc: 1 }
  const tick = () => Promise.resolve()
  const m = (row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([k, c]) => {
      if (c === undefined) return true
      if (k === "cliente" && c && typeof c === "object") {
        const cli = state.cliente.find((x) => x.id === row.clienteId)
        return !!cli && Object.entries(c as Row).every(([kk, vv]) => cli[kk] === vv)
      }
      if (c && typeof c === "object" && "not" in (c as Row)) return row[k] !== (c as Row).not
      return row[k] === c
    })
  const client: Row = {
    oficioTrabajo: {
      findUnique: async ({ where }: Row) => { const r = state.oficio.find((x) => m(x, where)); return r ? { ...r } : null },
      findFirst: async ({ where }: Row) => { const r = state.oficio.find((x) => m(x, where)); return r ? { ...r } : null },
      update: async ({ where, data }: Row) => {
        await tick()
        const r = state.oficio.find((x) => m(x, where))!
        Object.assign(r, data)
        return { ...r }
      },
      updateMany: async ({ where, data }: Row) => {
        await tick()
        const rows = state.oficio.filter((r) => m(r, where))
        rows.forEach((r) => Object.assign(r, data))
        return { count: rows.length }
      },
    },
    cuentaCobrar: {
      create: async ({ data }: Row) => {
        await tick()
        const r = { id: state.nextCc++, ...data }
        state.cc.push(r)
        return { ...r }
      },
      findFirst: async ({ where }: Row) => {
        const r = state.cc.find((x) => m(x, where))
        return r ? { ...r } : null
      },
      updateMany: async ({ where, data }: Row) => {
        await tick()
        const rows = state.cc.filter((r) => m(r, where))
        rows.forEach((r) => Object.assign(r, data))
        return { count: rows.length }
      },
      delete: async ({ where }: Row) => {
        const i = state.cc.findIndex((x) => m(x, where))
        if (i >= 0) state.cc.splice(i, 1)
        return {}
      },
    },
    cliente: { findFirst: async ({ where }: Row) => state.cliente.find((x) => m(x, where)) ?? null },
    caja: { findFirst: async ({ where }: Row) => state.caja.find((x) => m(x, where)) ?? null },
    movimientoCaja: {
      create: async ({ data }: Row) => {
        const r = { id: state.mov.length + 1, ...data }
        state.mov.push(r)
        return r
      },
    },
    mercadoPagoTransaccion: {
      findUnique: async ({ where }: Row) => state.mpTx.find((x) => m(x, where)) ?? null,
      update: async ({ where, data }: Row) => {
        const r = state.mpTx.find((x) => m(x, where))!
        Object.assign(r, data)
        return r
      },
    },
  }
  client.$transaction = async (fn: (t: Row) => Promise<unknown>) => fn(client)
  return { state, client }
})

vi.mock("@/lib/prisma", () => ({ prisma: db.client }))

import {
  aprobarPresupuestoPublico,
  registrarCobroSaldoTrabajo,
  updateTrabajo,
} from "@/lib/oficios/oficios-service"
import { aplicarSaldoOficioDesdeMp, aplicarSenaOficioDesdeMp } from "@/lib/oficios/aplicar-sena-mp"
import { calcularSaldoOficio } from "@/lib/oficios/oficio-cuenta-cobrar"

const E1 = 1
const E2 = 2

function trabajo(over: Row = {}): Row {
  const r = {
    id: "t1",
    empresaId: E1,
    clienteId: 10,
    tokenPublico: "tok-1",
    numero: 7,
    titulo: "Instalación split",
    estado: "PRESUPUESTADO",
    montoAcordado: null,
    porcentajeSena: 30,
    senaPagada: false,
    saldoPagado: false,
    mpPaymentIdSaldo: null,
    medioPagoFinal: null,
    fechaPactada: null,
    cuentaCorrienteId: null,
    opcionesPresupuesto: {
      opciones: [
        { nivel: "basico", total: 100_000, garantiaMeses: 3 },
        { nivel: "premium", total: 200_000, garantiaMeses: 12 },
      ],
    },
    ...over,
  }
  db.state.oficio.push(r)
  return r
}

let mpSeq = 100
function mpTx(over: Row = {}) {
  const r = { id: ++mpSeq, empresaId: E1, estado: "approved", conciliado: false, ...over }
  db.state.mpTx.push(r)
  return r
}
const webhook = (t: Row, tx: Row, payId: string, monto = 70_000) =>
  aplicarSaldoOficioDesdeMp({ empresaId: t.empresaId, transaccionId: tx.id, externalRef: `OFICIO_SALDO_${t.id}`, monto, mpPaymentId: payId })

beforeEach(() => {
  const s = db.state
  s.oficio.length = 0
  s.cc.length = 0
  s.cliente.length = 0
  s.caja.length = 0
  s.mov.length = 0
  s.mpTx.length = 0
  s.nextCc = 1
  s.cliente.push({ id: 10, empresaId: E1 }, { id: 20, empresaId: E2 })
  s.caja.push({ id: 1, empresaId: E1, estado: "abierta" })
})

describe("saldo de oficio", () => {
  it("saldo = acordado − round(acordado × %seña), igual que pagar-saldo", () => {
    expect(calcularSaldoOficio(100_000, 30)).toBe(70_000)
    expect(calcularSaldoOficio("100001", 30)).toBe(70_001)
    expect(calcularSaldoOficio(null, 30)).toBe(0)
    expect(calcularSaldoOficio(1000, 100)).toBe(0)
  })
})

describe("aprobar presupuesto → CuentaCobrar", () => {
  it("crea una CC por el saldo y guarda el vínculo en cuentaCorrienteId", async () => {
    const t = trabajo()
    const r = await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    expect(db.state.cc).toHaveLength(1)
    expect(db.state.cc[0]).toMatchObject({
      clienteId: 10, montoOriginal: 70_000, montoPagado: 0, saldo: 70_000, estado: "pendiente", numeroCuota: 1,
    })
    expect(db.state.cc[0].observaciones).toContain("OFICIO:t1")
    expect(t.cuentaCorrienteId).toBe(db.state.cc[0].id)
    expect(r.cuentaCorrienteId).toBe(db.state.cc[0].id)
    expect(t.estado).toBe("CONFIRMADO")
  })

  it("aprobar dos veces (secuencial o en paralelo) no crea dos CC", async () => {
    trabajo()
    await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    expect(db.state.cc).toHaveLength(1)

    db.state.oficio.length = 0
    db.state.cc.length = 0
    trabajo()
    await Promise.all([
      aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" }),
      aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" }),
      aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" }),
    ])
    expect(db.state.cc).toHaveLength(1)
    expect(db.state.oficio[0].cuentaCorrienteId).toBe(db.state.cc[0].id)
  })

  it("re-aprobar con otra opción re-sincroniza la CC si está intacta; si ya tiene pagos no la toca", async () => {
    trabajo()
    await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    await aprobarPresupuestoPublico("tok-1", { opcionElegida: "premium" })
    expect(db.state.cc).toHaveLength(1)
    expect(db.state.cc[0]).toMatchObject({ montoOriginal: 140_000, saldo: 140_000 })

    db.state.cc[0].montoPagado = 1000
    db.state.cc[0].estado = "parcial"
    await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    expect(db.state.cc[0]).toMatchObject({ montoOriginal: 140_000, estado: "parcial" })
  })

  it("trabajo sin cliente: aprueba igual y no genera CC", async () => {
    const t = trabajo({ clienteId: null })
    const r = await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    expect(r.estado).toBe("CONFIRMADO")
    expect(t.cuentaCorrienteId).toBeNull()
    expect(db.state.cc).toHaveLength(0)
  })

  it("cliente de otra empresa: no se crea CC sobre un cliente ajeno", async () => {
    trabajo({ clienteId: 20 }) // cliente 20 es de la empresa 2
    await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    expect(db.state.cc).toHaveLength(0)
  })

  it("otras vías de aprobación: dueño pasa a CONFIRMADO (updateTrabajo) y seña MP desde PRESUPUESTADO", async () => {
    trabajo({ montoAcordado: 100_000 })
    await updateTrabajo(E1, "t1", { estado: "CONFIRMADO" as never })
    expect(db.state.cc).toHaveLength(1)
    await updateTrabajo(E1, "t1", { estado: "EN_CURSO" as never }) // idempotente
    expect(db.state.cc).toHaveLength(1)

    db.state.oficio.length = 0
    db.state.cc.length = 0
    trabajo({ id: "t2", tokenPublico: "tok-2", montoAcordado: 100_000 })
    const tx = mpTx()
    const r = await aplicarSenaOficioDesdeMp({ empresaId: E1, transaccionId: tx.id, externalRef: "OFICIO_SENA_t2", monto: 30_000, mpPaymentId: "s-1" })
    expect(r.ok).toBe(true)
    expect(db.state.cc).toHaveLength(1)
    expect(db.state.cc[0].montoOriginal).toBe(70_000)
    // el trabajo ya tiene vínculo: una aprobación posterior no duplica
    await aprobarPresupuestoPublico("tok-2", { opcionElegida: "basico" })
    expect(db.state.cc).toHaveLength(1)
  })
})

describe("confirmar saldo → liquida la CuentaCobrar", () => {
  async function aprobado(over: Row = {}) {
    const t = trabajo(over)
    await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    t.senaPagada = true
    t.estado = "EN_CURSO"
    return t
  }

  it("webhook MP: CC queda pagada (montoPagado = original, saldo 0) y el trabajo FINALIZADO", async () => {
    const t = await aprobado()
    const r = await webhook(t, mpTx(), "p-1")
    expect(r).toMatchObject({ ok: true, saldoPagado: true })
    expect(db.state.cc[0]).toMatchObject({ montoOriginal: 70_000, montoPagado: 70_000, saldo: 0, estado: "pagada" })
    expect(t).toMatchObject({ saldoPagado: true, estado: "FINALIZADO", mpPaymentIdSaldo: "p-1" })
    expect(db.state.mov).toHaveLength(1)
  })

  it("webhook repetido (mismo o distinto paymentId): no vuelve a liquidar ni a asentar caja", async () => {
    const t = await aprobado()
    await webhook(t, mpTx(), "p-1")
    const ccDespues = { ...db.state.cc[0] }
    const dup = await webhook(t, mpTx(), "p-1")
    const dup2 = await webhook(t, mpTx(), "p-2")
    expect(dup).toMatchObject({ ok: true, skipped: true, reason: "already_paid" })
    expect(dup2).toMatchObject({ ok: true, skipped: true })
    expect(db.state.cc[0]).toEqual(ccDespues)
    expect(db.state.mov).toHaveLength(1)
    expect(t.mpPaymentIdSaldo).toBe("p-1")
  })

  it("dos webhooks en paralelo: gana uno solo (una liquidación, un movimiento de caja)", async () => {
    const t = await aprobado()
    const [a, b] = await Promise.all([webhook(t, mpTx(), "p-1"), webhook(t, mpTx(), "p-2")])
    const skipped = [a, b].filter((x) => x.ok && x.skipped).length
    expect(skipped).toBe(1)
    expect(db.state.mov).toHaveLength(1)
    expect(db.state.cc[0]).toMatchObject({ montoPagado: 70_000, saldo: 0, estado: "pagada" })
  })

  it("cobro manual y después webhook: la CC se liquida una sola vez y el webhook no duplica nada", async () => {
    const t = await aprobado()
    await registrarCobroSaldoTrabajo(E1, "t1", { medioPagoFinal: "efectivo" })
    expect(db.state.cc[0]).toMatchObject({ montoPagado: 70_000, saldo: 0, estado: "pagada" })
    expect(db.state.mov).toHaveLength(1)

    const r = await webhook(t, mpTx(), "p-9")
    expect(r).toMatchObject({ ok: true, skipped: true })
    expect(db.state.cc[0]).toMatchObject({ montoPagado: 70_000, saldo: 0 })
    expect(db.state.mov).toHaveLength(1)
  })

  it("webhook y después cobro manual: el manual es no-op (no re-liquida ni asienta caja de nuevo)", async () => {
    const t = await aprobado()
    await webhook(t, mpTx(), "p-1")
    await registrarCobroSaldoTrabajo(E1, "t1", { medioPagoFinal: "efectivo" })
    expect(db.state.cc[0]).toMatchObject({ montoPagado: 70_000, saldo: 0, estado: "pagada" })
    expect(db.state.mov).toHaveLength(1)
    expect(t.medioPagoFinal).toBe("mercadopago")
  })

  it("webhook y cobro manual en paralelo: un solo ganador", async () => {
    const t = await aprobado()
    await Promise.all([webhook(t, mpTx(), "p-1"), registrarCobroSaldoTrabajo(E1, "t1", { medioPagoFinal: "efectivo" })])
    expect(db.state.cc).toHaveLength(1)
    expect(db.state.cc[0]).toMatchObject({ montoPagado: 70_000, saldo: 0, estado: "pagada" })
    expect(db.state.mov).toHaveLength(1)
  })

  it("trabajo sin cliente: el saldo se cobra igual y no hay CC", async () => {
    const t = await aprobado({ clienteId: null })
    expect(db.state.cc).toHaveLength(0)
    const r = await webhook(t, mpTx(), "p-1")
    expect(r).toMatchObject({ ok: true, saldoPagado: true })
    await registrarCobroSaldoTrabajo(E1, "t1", { medioPagoFinal: "efectivo" })
    expect(db.state.cc).toHaveLength(0)
    expect(t.saldoPagado).toBe(true)
  })

  it("trabajo legacy aprobado antes de este cambio (sin vínculo): no inventa CC al cobrar", async () => {
    const t = trabajo({ estado: "EN_CURSO", montoAcordado: 100_000, senaPagada: true })
    await webhook(t, mpTx(), "p-1")
    expect(db.state.cc).toHaveLength(0)
    expect(t.saldoPagado).toBe(true)
  })
})

describe("cross-tenant", () => {
  it("un trabajo de la empresa 1 con cuentaCorrienteId apuntando a una CC de la empresa 2 no la toca", async () => {
    const ajena = { id: 99, clienteId: 20, montoOriginal: 5000, montoPagado: 0, saldo: 5000, estado: "pendiente" }
    db.state.cc.push(ajena)
    const t = trabajo({ estado: "EN_CURSO", montoAcordado: 100_000, senaPagada: true, cuentaCorrienteId: 99 })
    await webhook(t, mpTx(), "p-1")
    expect(t.saldoPagado).toBe(true)
    expect(ajena).toMatchObject({ montoPagado: 0, saldo: 5000, estado: "pendiente" })

    const t2 = trabajo({ id: "t2", tokenPublico: "tok-2", estado: "EN_CURSO", montoAcordado: 100_000, senaPagada: true, cuentaCorrienteId: 99 })
    await registrarCobroSaldoTrabajo(E1, "t2", { medioPagoFinal: "efectivo" })
    expect(t2.saldoPagado).toBe(true)
    expect(ajena).toMatchObject({ montoPagado: 0, saldo: 5000, estado: "pendiente" })
  })

  it("re-aprobar un trabajo cuyo vínculo apunta a una CC ajena no la re-sincroniza", async () => {
    const ajena = { id: 99, clienteId: 20, montoOriginal: 5000, montoPagado: 0, saldo: 5000, estado: "pendiente" }
    db.state.cc.push(ajena)
    trabajo({ cuentaCorrienteId: 99 })
    await aprobarPresupuestoPublico("tok-1", { opcionElegida: "basico" })
    expect(ajena).toMatchObject({ montoOriginal: 5000, saldo: 5000 })
  })

  it("cobro manual de otra empresa no encuentra el trabajo (null) y no liquida nada", async () => {
    trabajo({ estado: "EN_CURSO", montoAcordado: 100_000, senaPagada: true })
    expect(await registrarCobroSaldoTrabajo(E2, "t1", { medioPagoFinal: "efectivo" })).toBeNull()
    expect(db.state.oficio[0].saldoPagado).toBe(false)
  })
})
