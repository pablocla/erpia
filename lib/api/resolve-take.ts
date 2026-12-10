/** Techo de filas por request en listados calientes (serverless). */
export const MAX_LIST_TAKE = 200

/**
 * `take` de Prisma: respeta el límite pedido y nunca pasa de 200.
 * Sin número finito > 0 usa `fallback`, también topado.
 */
export function resolveTake(limit: unknown, fallback = MAX_LIST_TAKE): number {
  const cap = (value: number) => Math.min(value, MAX_LIST_TAKE)
  if (limit === null || limit === undefined || limit === "") return cap(fallback)
  const n = typeof limit === "number" ? limit : Number(limit)
  if (!Number.isFinite(n) || n <= 0) return cap(fallback)
  return cap(Math.floor(n))
}
