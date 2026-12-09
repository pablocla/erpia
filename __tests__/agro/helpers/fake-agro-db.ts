/**
 * Prisma en memoria para tests de Agro Fase 0.
 *
 * Emula lo mínimo de Postgres que importa para concurrencia:
 *  - $transaction interactiva con rollback (undo log).
 *  - Locks de fila: updateMany/insert toman el lock hasta el fin de la transacción;
 *    otra transacción que quiera la misma fila espera. updateMany re-evalúa el WHERE
 *    después de obtener el lock (como READ COMMITTED).
 *  - Unicidad (P2002) y createMany({ skipDuplicates }) = ON CONFLICT DO NOTHING
 *    (espera a que termine la transacción que insertó la fila en conflicto).
 * Cada operación cede el event loop (setTimeout 0) para intercalar transacciones.
 */
type Row = Record<string, any>
type Ctx = { id: number; locks: Set<string>; undo: Array<() => void> }

const MODELS = [
  "agroGrano", "agroSilo", "agroContrato", "agroTicketBalanza", "agroLiquidacion", "agroLote",
  "agroPrecioPizarra", "proveedor", "cliente", "parametroFiscal", "asientoContable",
  "recibo", "ordenPago", "numerador", "cuentaCobrar", "cuentaPagar", "tipoAsiento", "plantillaAsiento",
  "cuentaBancaria", "cheque", "retencionSICORE", "regimenRetencion", "mercadoPagoTransaccion",
] as const

const UNIQUES: Record<string, string[][]> = {
  parametroFiscal: [["empresaId", "clave", "pais"]],
  agroContrato: [["numero"]], // @unique global (schema actual)
  agroLiquidacion: [["numero"]], // @unique global (schema actual)
  agroTicketBalanza: [["empresaId", "numero"]],
  agroSilo: [["empresaId", "nombre"]],
  recibo: [["numero"]], // @unique GLOBAL en el schema
  ordenPago: [["numero"]], // @unique GLOBAL en el schema
  numerador: [["empresaId", "tipoDocumento", "sucursal"]], // sucursal NULL no cuenta (como Postgres)
  agroGrano: [["empresaId", "codigo"]],
}

const DEFAULTS: Record<string, Row> = {
  agroGrano: { activo: true, unidad: "tn", iva: 10.5 },
  agroSilo: { activo: true, stockActualTn: 0, granoId: null },
  agroContrato: { estado: "abierto", toneladasEntregadas: 0, proveedorId: null, clienteId: null },
  agroLiquidacion: { estado: "pendiente" },
  agroTicketBalanza: { estado: "confirmado" },
  agroLote: { activo: true },
  numerador: { ultimoNumero: 0, digitos: 6, sucursal: null, activo: true },
  tipoAsiento: { activo: true },
}

/** Columnas con @default(now()) propias de cada modelo */
const nowDefaults = (model: string): Row =>
  model === "agroTicketBalanza" ? { fecha: new Date() }
  : model === "agroLiquidacion" ? { fechaEmision: new Date() }
  : model === "agroPrecioPizarra" ? { fechaData: new Date() }
  : {}

const tick = () => new Promise<void>((r) => setTimeout(r, 0))

function cmp(v: any, cond: any): boolean {
  if (cond !== null && typeof cond === "object" && !(cond instanceof Date) && !Array.isArray(cond)) {
    for (const [op, x] of Object.entries(cond)) {
      if (op === "in" && !(x as any[]).includes(v)) return false
      if (op === "not" && (typeof x === "object" && x !== null ? cmp(v, x) : v === x)) return false
      if (op === "gte" && !(v >= (x as any))) return false
      if (op === "gt" && !(v > (x as any))) return false
      if (op === "lte" && !(v <= (x as any))) return false
      if (op === "lt" && !(v < (x as any))) return false
      if (op === "startsWith" && !(typeof v === "string" && v.startsWith(x as string))) return false
      if (op === "equals" && v !== x) return false
    }
    return true
  }
  return v === cond
}

const matches = (row: Row, where: Row = {}) =>
  Object.entries(where).every(([k, c]) => {
    if (c === undefined) return true
    if (k === "OR" && Array.isArray(c)) return c.some((w) => matches(row, w as Row))
    // filtros relacionales { cliente: { empresaId } } / { proveedor: { empresaId } }: el fixture lleva empresaId
    if ((k === "cliente" || k === "proveedor") && c && typeof c === "object" && "empresaId" in (c as Row)) {
      return row.empresaId === (c as Row).empresaId
    }
    return cmp(row[k], c)
  })

function project(row: Row | undefined, select?: Row) {
  if (!row) return null
  if (!select) return { ...row }
  return Object.fromEntries(Object.keys(select).filter((k) => select[k]).map((k) => [k, row[k]]))
}

function applyData(row: Row, data: Row) {
  for (const [k, v] of Object.entries(data)) {
    if (v !== null && typeof v === "object" && !(v instanceof Date)) {
      if ("increment" in v) row[k] = Number(row[k] ?? 0) + Number(v.increment)
      else if ("decrement" in v) row[k] = Number(row[k] ?? 0) - Number(v.decrement)
      else row[k] = v
    } else row[k] = v
  }
}

export class FakeAgroDb {
  data: Record<string, Row[]> = {}
  private nextId = 1
  private txSeq = 1
  private owners = new Map<string, number>()
  private waiters = new Map<string, Array<() => void>>()
  client: any

  constructor() {
    this.reset()
    this.client = this.makeClient(null)
  }

  reset() {
    this.data = Object.fromEntries(MODELS.map((m) => [m, []]))
    this.owners.clear()
    this.waiters.clear()
  }

  /** Inserta filas directo (fixture), devuelve la fila con id. */
  seed(model: (typeof MODELS)[number], row: Row): Row {
    const full = { id: this.nextId++, createdAt: new Date(), updatedAt: new Date(), ...nowDefaults(model), ...(DEFAULTS[model] ?? {}), ...row }
    this.data[model].push(full)
    return full
  }

  rows(model: (typeof MODELS)[number]) {
    return this.data[model]
  }

  private key(model: string, id: number) {
    return `${model}:${id}`
  }

  private async lock(key: string, ctx: Ctx | null) {
    for (;;) {
      const owner = this.owners.get(key)
      if (owner === undefined || (ctx && owner === ctx.id)) break
      await new Promise<void>((r) => {
        const q = this.waiters.get(key) ?? []
        q.push(r)
        this.waiters.set(key, q)
      })
    }
    if (ctx) {
      this.owners.set(key, ctx.id)
      ctx.locks.add(key)
    }
  }

  private release(ctx: Ctx) {
    for (const key of ctx.locks) {
      this.owners.delete(key)
      const q = this.waiters.get(key) ?? []
      this.waiters.delete(key)
      q.forEach((r) => r())
    }
    ctx.locks.clear()
  }

  private conflict(model: string, row: Row): Row | undefined {
    for (const cols of UNIQUES[model] ?? []) {
      const hit = this.data[model].find((r) => r !== row && cols.every((c) => r[c] === row[c] && r[c] != null))
      if (hit) return hit
    }
    return undefined
  }

  private makeClient(ctx: Ctx | null): any {
    const client: any = {}
    for (const m of MODELS) client[m] = this.delegate(m, ctx)
    client.$transaction = async (fn: any) => {
      if (typeof fn !== "function") return Promise.all(fn)
      if (ctx) return fn(client) // anidada → misma transacción
      return this.runTx(fn)
    }
    return client
  }

  private async runTx(fn: (tx: any) => Promise<any>) {
    const ctx: Ctx = { id: this.txSeq++, locks: new Set(), undo: [] }
    const tx = this.makeClient(ctx)
    try {
      const r = await fn(tx)
      this.release(ctx)
      return r
    } catch (e) {
      for (const u of ctx.undo.reverse()) u()
      this.release(ctx)
      throw e
    }
  }

  private delegate(model: string, ctx: Ctx | null) {
    const db = this
    const table = () => db.data[model]
    const insert = async (data: Row, skipDuplicates: boolean): Promise<Row | null> => {
      const row = { id: db.nextId++, createdAt: new Date(), updatedAt: new Date(), ...nowDefaults(model), ...(DEFAULTS[model] ?? {}), ...data }
      for (;;) {
        const hit = db.conflict(model, row)
        if (!hit) break
        const owner = db.owners.get(db.key(model, hit.id))
        if (owner !== undefined && (!ctx || owner !== ctx.id)) {
          await db.lock(db.key(model, hit.id), null) // esperar a la tx que la insertó/bloqueó
          continue
        }
        if (skipDuplicates) return null
        throw Object.assign(new Error(`Unique constraint failed on ${model}`), { code: "P2002" })
      }
      table().push(row)
      if (ctx) {
        db.owners.set(db.key(model, row.id), ctx.id)
        ctx.locks.add(db.key(model, row.id))
        ctx.undo.push(() => {
          const i = table().indexOf(row)
          if (i >= 0) table().splice(i, 1)
        })
      }
      return row
    }
    return {
      async findFirst(args: Row = {}) {
        await tick()
        let rows = table().filter((r) => matches(r, args.where))
        if (args.orderBy) {
          const [[f, dir]] = Object.entries(args.orderBy as Row)
          rows = [...rows].sort((a, b) => (a[f] < b[f] ? -1 : a[f] > b[f] ? 1 : 0) * (dir === "desc" ? -1 : 1))
        }
        return project(rows[0], args.select)
      },
      async findMany(args: Row = {}) {
        await tick()
        let rows = table().filter((r) => matches(r, args.where))
        if (args.skip) rows = rows.slice(args.skip)
        if (args.take) rows = rows.slice(0, args.take)
        return rows.map((r) => project(r, args.select))
      },
      async findUnique(args: Row = {}) {
        return this.findFirst(args)
      },
      async update(args: Row) {
        await tick()
        const r = table().find((x) => matches(x, args.where))
        if (!r) throw Object.assign(new Error("Record not found"), { code: "P2025" })
        await db.lock(db.key(model, r.id), ctx)
        const old = { ...r }
        applyData(r, args.data)
        if (ctx) ctx.undo.push(() => {
          for (const k of Object.keys(r)) delete r[k]
          Object.assign(r, old)
        })
        return { ...r }
      },
      async count(args: Row = {}) {
        await tick()
        return table().filter((r) => matches(r, args.where)).length
      },
      async aggregate(args: Row = {}) {
        await tick()
        const rows = table().filter((r) => matches(r, args.where))
        const _sum: Row = {}
        for (const f of Object.keys(args._sum ?? {})) _sum[f] = rows.length ? rows.reduce((s, r) => s + Number(r[f] ?? 0), 0) : null
        return { _sum }
      },
      async create(args: Row) {
        await tick()
        return project((await insert(args.data, false))!, args.select)
      },
      async createMany(args: Row) {
        await tick()
        let count = 0
        for (const d of args.data as Row[]) if (await insert(d, !!args.skipDuplicates)) count++
        return { count }
      },
      async updateMany(args: Row) {
        await tick()
        const candidatos = table().filter((r) => matches(r, args.where))
        let count = 0
        for (const r of candidatos) {
          await db.lock(db.key(model, r.id), ctx)
          if (!table().includes(r) || !matches(r, args.where)) continue // re-check post-lock
          const old = { ...r }
          applyData(r, args.data)
          if (ctx) ctx.undo.push(() => {
            for (const k of Object.keys(r)) delete r[k]
            Object.assign(r, old)
          })
          count++
        }
        return { count }
      },
    }
  }
}

export const fakeAgroDb = new FakeAgroDb()
