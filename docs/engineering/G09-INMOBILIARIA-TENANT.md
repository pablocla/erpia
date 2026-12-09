# G-09 · Auditoría de aislamiento multi-tenant — Inmobiliaria

Base: `origin/main` @ `74d04f5`. Sin schema ni migraciones. Suite: `__tests__/inmobiliaria/inmobiliaria-tenant.test.ts`.

## Veredicto

**No se encontró ninguna fuga real de lectura/escritura cross-tenant por id**: todas las rutas filtraban por `auth.empresaId`
(`whereEmpresa` o `cliente: { empresaId }` para `CuentaCobrar`, que no tiene `empresaId` propio).
Lo que sí había (corregido):

| # | Hallazgo | Tipo | Fix |
|---|----------|------|-----|
| 1 | Recurso ajeno/inexistente respondía 400 (contratos) o **500 sin manejar** (propiedades `estado`/`crear`) | Contrato 404 incumplido | `InmobiliariaNotFoundError` + `respuestaErrorInmobiliaria` → 404; validaciones → 400 |
| 2 | `facturarAlquileresMensuales(periodo, empresaId)` usaba `...(empresaId ? {empresaId} : {})`: `empresaId = 0/NaN` degradaba en silencio a corrida **global** (todos los tenants) | Fuga latente | `!== undefined` + validación entero > 0; `facturarAlquileresEmpresa` exige id válido |
| 3 | Facturación mensual: el inquilino se toma por relación y `tx.cliente.update({where:{id}})` no verificaba empresa → un contrato con inquilino de otra empresa endeudaba a un cliente ajeno | Integridad cross-tenant (por relación) | se omite con error si `inquilino.empresaId !== contrato.empresaId`; `cliente.updateMany({id, empresaId})` |
| 4 | Facturación no idempotente en carrera (dos POST/cron simultáneos duplicaban factura + CxC + deuda) | Doble cobro | claim `updateMany` sobre `ultimoPeriodoFacturado` dentro de la tx |
| 5 | `crearContratoAlquiler`: los chequeos de cliente estaban tras `typeof prisma.cliente?.findFirst === "function"` (se salteaban si faltaba) y el contrato activo no filtraba empresa; dos requests en paralelo podían crear 2 contratos activos | Hardening + carrera | validaciones siempre; compuerta atómica `propiedad.updateMany(estado != alquilada)` en la tx |
| 6 | `actualizarEstadoPropiedad` / `finalizarContrato` tenían ramas fallback con `update({where:{id}})` sin empresa (muertas en prod, vivas en mocks) | Fuga latente | eliminadas; solo `updateMany` con `whereEmpresa` |
| 7 | `finalizarContrato` repetido liberaba la propiedad aunque ya estuviera re-alquilada | Bug de estado | solo `activo → finalizado` libera (updateMany con `estado: "activo"`) |
| 8 | `aplicarAjusteContratoAlquiler`: lectura+escritura sin bloqueo (doble clic ajustaba 2 veces) | Doble ajuste | `updateMany` con `estado: "activo"` y `montoMensual` leído |
| 9 | Jobs de alertas: contactos por relación (inquilino/propietario, factura de la CxC) sin chequear empresa | Fuga latente (WhatsApp con el canal de otra empresa) | se ignoran contactos/facturas de otra empresa |
| 10 | `periodo` del POST facturar-mes aceptaba `2026-13`; `diaVencimiento` sin validar | Validación | período 01–12; día 1–28 |

## Mapa por ruta/función (archivo:línea en `origin/main`)

Todas las rutas autentican con `getAuthContext` y (salvo `portales`) exigen `tieneAccesoInmobiliaria`.

Líneas de `origin/main` (74d04f5). ✅ = ya aislado; 🔧 = corregido (ver tabla).

| Archivo:línea | Veredicto |
|---|---|
| `propiedades/route.ts:11` GET, `:28` POST | ✅ `getAuthContext` + `tieneAccesoInmobiliaria`; 🔧 `:39-46` estado y `:52` crear sin try/catch (500) |
| `contratos/route.ts:11` GET | ✅ |
| `contratos/route.ts:36` finalizar, `:46` ajustar, `:62-86` crear | ✅ filtrado por empresa; 🔧 ajeno devolvía 400 |
| `facturar-mes/route.ts:14` GET, `:35` POST | ✅ `empresaId` auth; 🔧 período `2026-13`, motor sin guard |
| `cobrar-alquiler/route.ts:15` POST (`:29-41`), `:124` GET (`:133`) | ✅ CxC por `cliente: { empresaId }`, ajeno → 404 (sin cambios) |
| `portales/route.ts:6` | ✅ `listarConexionesEmpresa(auth.empresaId)`; sin gate de módulo (residual) |
| `inmobiliaria-access.ts:12` | ✅ |
| `portales-argentinos.ts` | ✅ catálogo estático, sin datos de tenant |
| `inmobiliaria-service.ts:14` listarPropiedades, `:106` listarContratos, `:245` resumen | ✅ |
| `:32` crearPropiedad | ✅ propietario por empresa; 🔧 guard `typeof` (`:46`) |
| `:73` actualizarEstadoPropiedad | ✅ `updateMany` scoped; 🔧 fallback sin empresa (`:100`) |
| `:118` crearContratoAlquiler | ✅ propiedad/inquilino/propietario por empresa; 🔧 `:150` guard, `:166` activo sin empresa, `:174` carrera |
| `:212` finalizarContrato | ✅ scoped; 🔧 fallback sin empresa (`:233-241`) y re-finalizar libera propiedad |
| `alquileres-service.ts:29/:36` facturar | 🔧 `:42` `empresaId` falsy → global; `:119` cliente sin empresa; `:124` sin claim |
| `:142` alertarContratosPorVencer, `:211` alertarAlquileresImpagos | ✅ usan `empresaId` de la fila; 🔧 contactos/facturas por relación sin chequeo |
| `:295` calcularAjusteAlquiler | ✅ puro |
| `:320` aplicarAjusteContratoAlquiler | ✅ scoped; 🔧 doble aplicación |

## ICL / IPC

`calcularAjusteAlquiler` (`alquileres-service.ts:295`): `montoNuevo = round(monto × (1 + pct/100))` a peso entero, `0 < pct ≤ 500`.
**El porcentaje lo ingresa el usuario**: el repo no tiene serie ICL (BCRA) ni IPC (INDEC) para alquileres (`lib/inflacion` es de re-expresión contable y
no se usa acá), ni periodicidad por contrato (sin campo en schema) ni historial de ajustes (solo una nota en `observaciones`). No se inventó ningún índice.
Falta, y requiere dato/decisión: fuente del índice (BCRA/INDEC), frecuencia de ajuste (3/4/6/12 meses), cálculo `ICL_fin/ICL_ini − 1`.

## Residuales

- `cobrosService.registrarCobro` (`lib/cobros/cobros-service.ts:167`, compartido con Soft) valida la CxC con `findUnique({id})` sin empresa; las rutas de inmobiliaria lo cubren validando antes, pero otros callers dependen de eso. No se tocó (fuera de G-09, riesgo Soft).
- `cobrar-alquiler` acepta cualquier CxC del tenant (no solo "Alquiler") y `medioPago` sin whitelist; doble cobro simultáneo depende de `registrarCobro`.
- `portales` (GET) no exige `tieneAccesoInmobiliaria` (solo expone catálogo + conexiones propias); queda por consistencia.
- Cambiar manualmente el estado de una propiedad a `disponible/vendida` con contrato activo no se bloquea.
- Contratos legacy con `propiedad.estado` inconsistente no se reparan.

