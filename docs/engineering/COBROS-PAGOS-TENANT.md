# Cobros y pagos — aislamiento multi-tenant

Rama `fix/cobros-pagos-tenant` sobre `fix/numeracion-atomica` (c780bb8). Sin schema ni migraciones.
Tests: `__tests__/cobros/cobros-pagos-tenant.test.ts`, `__tests__/consorcios/consorcios-cobro-tenant.test.ts`.

## Fuga real

`cobrosService.registrarCobro` validaba las CxC con `cuentaCobrar.findUnique({ id })` y las actualizaba con `update({ id })`, y el
`clienteId` no se validaba nunca. `POST /api/cuentas-cobrar/cobros` (esquema completo) pasa `clienteId` e `items` tal cual del body:
**la empresa A podía descontar el saldo de una CxC de B** (y leer su saldo en el mensaje "excede saldo $X"). `pagosService.registrarPago`
ya filtraba la CxP por `proveedor.empresaId`, pero no validaba `proveedorId` (la OP quedaba creada en un proveedor de B, con SICORE
incluido) ni `cheque.cuentaEmisorId`, y `obtenerRetencionesSICORE(desde, hasta)` devolvía las retenciones de todas las empresas.

## Cambios

- `cobros-service`: `assertClienteEmpresa`; CxC buscadas por `{ id, clienteId, cliente: { empresaId } }` (previo y dentro de la tx);
  escritura con `updateMany` scoped + bloqueo optimista por saldo; items no vacíos, monto > 0, mismas CxC repetidas se suman; `aplicarCobroCliente` valida cliente.
- `pagos-service`: idem con `proveedor`/`proveedor: { empresaId }`; `cuentaEmisorId` validada con `assertCuentaBancoEmpresa`;
  `obtenerRetencionesSICORE(empresaId, desde, hasta)` filtra por relación.
- Error: `TenantViolationError` (ya existente en `lib/auth/tenant-validate`, convención: 404). Las rutas que llaman a los servicios lo mapean a 404.
- `consorcios-cobro-service`: el residente debe ser cliente de la empresa antes de buscar/crear CxC.
- `fake-agro-db`: modelos extra (cuentaBancaria, cheque, retencionSICORE, regimenRetencion, mercadoPagoTransaccion) y filtro `OR`.

## Residuales

- `chequeService.endosarChequeTercero` y `crearDesdeCobro/Pago` no son parte de esta tanda (el endoso ya filtra por empresa; responde 500 genérico).
- Las rutas `cuentas-cobrar/cobros` y `cuentas-pagar/pagos` siguen devolviendo 400 por coincidencia de texto ("excede", "requerid"), no por tipo de error.
- POS, fiado y caja no llaman a `registrarCobro`: tienen su propio camino (`cobrarFiadoLibreta`), fuera de esta auditoría.
