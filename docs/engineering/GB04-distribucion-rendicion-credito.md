# GB04 — Límite de crédito en preventa y rendición de hoja de ruta

Rama `feat/gb04-distribucion-rendicion-credito` desde `origin/main` (`80e912be`). Sin cambios de `prisma/schema.prisma` ni migraciones. El SQL de `prisma/proposals/gb04-rendicion-hoja-ruta.sql` no está aplicado.

## Crédito

Reglas puras en `lib/distribucion/preventa-reglas.ts`.

- `sumarDeudaAbierta` suma `saldo` de cuentas `pendiente`, `parcial` y `vencida`. Ignora `pagada` e `incobrable`.
- `Cliente.limiteCredito > 0` es el tope. `0` o `null` significa sin tope propio (el comentario del schema). Si además hay `limiteDefault > 0`, ese default es el tope.
- El default sale de `ParametroFiscal` de la empresa, clave `limite_credito_default`, `activo = true`. Si no hay fila, no hay default.
- Sin tope: `{ permitido: true, nivel: "sin_limite" }`.
- `deuda + pedido > tope`: `{ permitido: false, nivel: "bloqueado", motivo: "Supera el límite de crédito" }` más `deuda`, `pedido`, `tope` y `disponible` (`tope - deuda`).
- `deuda + pedido > 80%` del tope y todavía no lo pasa: `{ permitido: true, nivel: "alerta" }`. Igual al 80% o igual al tope no alerta ni bloquea.
- La deuda se lee así, siempre con la empresa del token ( `CuentaCobrar` no tiene `empresaId` ):

```ts
cuentaCobrar.findMany({
  where: { clienteId, cliente: { empresaId }, estado: { in: ["pendiente", "parcial", "vencida"] } },
  select: { saldo: true, estado: true },
})
```

Cliente de otra empresa: `cliente.findFirst({ where: { id, empresaId } })` → **404**. No se usa `findUnique` por id.

### Dónde se engancha

`POST /api/ventas/pedidos` (lo que llama `app/vendedor`):

- Alta: `prepararAltaPedido` corre **antes** de `crearPedidoVenta`. Bloqueado → **409** con `motivo` y los números. No se crea el borrador.
- Acción `confirmar`: `evaluarCreditoAlConfirmar` corre **antes** de `confirmarPedido`. Pedido de otra empresa → **404**. Bloqueado → **409**.
- El monto comparado en el alta es el total que va a persistir el servicio: subtotal + 21% de IVA (la misma cuenta fija de `VentasService.crearPedidoVenta`). En la confirmación se usa `pedido.total`, que ya trae ese IVA.
- Alerta (80%): el pedido sigue. La respuesta incluye `alertaCredito`. La app de vendedor la agrega al mensaje de éxito y, si el POST no es ok, muestra `motivo` en vez de tragar el 409.

### Precio de lista

`precioDeLista`: si hay precio de lista del cliente, ese manda; si no, el precio base. Después `Cliente.descuentoPct` (0–100). Nunca negativo.

En canal `VENDEDOR_RUTA` (el POST del preventista) se aplica esa regla y se manda el pedido con `usarListaPrecios: false`, salvo que la línea traiga `precioExplicitoSupervisor: true` y un `precioUnitario > 0`. El precio del carrito es catálogo, no un precio de supervisor.

Otros canales no se reescriben: si mandan `precioUnitario`, se respeta y el motor de precios de siempre sigue resolviendo las líneas sin precio.

## Rendición

`POST /api/distribucion/hojas-ruta/[id]/rendicion` usa `getAuthContext`. La hoja se busca con `findFirst({ where: { id, ...whereEmpresa(empresaId) }, include: { paradas } })`. Otra empresa o id inexistente → **404**, igual que sin fila.

Body (Zod): `efectivoRendido`, `cheques[{ numero, banco, monto, fecha? }]`, `transferencias[{ referencia, monto }]`, `rechazos[{ paradaId, productoId, cantidad, motivo? }]`, `montoEsperado?`.

Todo el cierre entra en `prisma.$transaction`:

- `totalRendido = efectivo + cheques + transferencias`.
- `diferencia = totalRendido - montoEsperado` (negativo = `faltante`, positivo = `sobrante`, cero = `ok`).
- Si no viene `montoEsperado`, se suman los `PedidoVenta.total` de los envíos de las paradas. Si tampoco hay esos totales, `montoEsperado` y `diferencia` quedan `null` y `tipo` es `ok`: no se inventa un esperado en cero. El body es la fuente cuando viene.
- Rechazo: la parada pasa a `no_entregado` (no existe estado parcial) y el detalle queda en `observaciones` / `motivoNoEntrega`. Si el producto es de la empresa, se incrementa `Producto.stock` y se crea `MovimientoStock` con columnas que ya existen: `tipo: "entrada"`, `cantidad`, `motivo`, `productoId`, `depositoId: null`, `empresaId`. La hoja no tiene depósito, así que el reingreso es al stock global. Producto de otra empresa: se anota el rechazo y no se mueve stock.
- `aplicarRechazo` arma ese movimiento. Es pura; el route solo lo persiste si el producto es válido.
- Cierre: `estado: "finalizada"`. El texto previo de `observaciones` se conserva. Se le agrega un bloque:

```
[[GB04_RENDICION]]
{ efectivo, cheques, transferencias, rechazos, diferencia, cerradoEn, ... }
[[/GB04_RENDICION]]
```

- Cheques y transferencias van solo en ese JSON. No se crean `Cheque` ni `Recibo`.
- Si la hoja ya está `finalizada` y el bloque se puede leer, se devuelve la misma rendición y no se vuelve a mover stock (tampoco se abre otra transacción).
- Respuesta: `{ hojaId, estado, totalRendido, montoEsperado, diferencia, tipo, rechazos }`.
- Si `$transaction` tira, no hay update de hoja ni movimiento fuera del callback: la ruta responde 500 y la transacción es el límite de atomicidad.

## SQL propuesto (no aplicado)

`prisma/proposals/gb04-rendicion-hoja-ruta.sql`: `rendiciones_hoja_ruta`, `rendicion_cheques` (con `chequeId` opcional para cuando exista un recibo), `rendicion_transferencias`, `rendicion_rechazos`. No hace falta para el stock.

## Residuales

- Pedidos confirmados y todavía no facturados no entran en la deuda: solo cuenta `CuentaCobrar` abierta. Un preventista puede abrir varios borradores que, sumados, pasen el tope; el freno duro de cada uno es el alta y, otra vez, la confirmación.
- En `VENDEDOR_RUTA` no se usan escalones ni el descuento del ítem de lista: manda `precioDeLista` (precio de la lista del cliente, o `precioVenta`, y después `descuentoPct`).
- La app muestra el precio de catálogo en el carrito; el número guardado puede ser el de la lista. El 409 sí se muestra.
- La sincronización offline que recibe 409 deja la visita en la cola, sin aviso en pantalla.
- Reingreso sin depósito. No pasa por `StockService` para no abrir otra transacción ni emitir eventos a mitad del cierre.
- Idempotencia es check-then-act. Dos POST paralelos sobre una hoja todavía no cerrada pueden duplicar el reingreso: no hay lock de fila.
- Si no hay `montoEsperado` ni totales en los envíos, la diferencia no se calcula.
- Cheques rendidos no entran a cartera hasta que exista la tabla propuesta (o un recibo).
