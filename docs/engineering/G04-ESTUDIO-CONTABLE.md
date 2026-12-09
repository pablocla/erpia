# G-04 · Panel Estudio Contable (CLV-10) — cierre de faltantes

Base: `origin/main` @ `74d04f5`. Sin schema ni migraciones.

## Estado en main antes de este cambio (resumen)

Ya estaban: invitación del estudio (`invitarClienteAEstudio`, vínculo inactivo `PENDIENTE_AUTORIZACION`), aceptación con un clic del dueño
(`autorizarEstudioDesdeCliente` + botón "Aceptar acceso"/link `?autorizar=<estudioId>` en `app/dashboard/contador/page.tsx`), `403` en
`/resumen` y `/export-iva` vía `assertContadorPuedeLeer` (solo `activo: true`), exportación pack/CITI/CSV por cliente (scope por `clienteEmpresaId`),
widget de comisiones (`resumenComisionesEstudio`) y semáforo. Test previo: solo `resumen` 403.

## Faltantes que se cerraron

| # | Faltante | Cambio |
|---|----------|--------|
| 1 | Semáforo: el estado real `rechazada_afip` no se contaba como CAE rechazado (filtro `["pendiente_cae","rechazada","error_afip"]`); no consideraba el plan | `ESTADOS_CAE_PENDIENTE_O_RECHAZADO` incluye `rechazada_afip`; `evaluarSemaforoEstudio()` (pura) suma plan `paused/cancelled` = rojo, trial vencido = rojo **salvo que la suscripción esté `authorized`**, trial ≤3 días = amarillo; la API devuelve `indicadores.motivos` y `planEstado` |
| 2 | Cualquier usuario de la empresa (cajero, mozo…) podía aceptar/rechazar/revocar el acceso del estudio | `POST /api/contador/clientes`: aceptar/rechazar/desvincular-estudio solo rol `dueno` (alias admin/administrador/propietario); invitar/desvincular-cliente solo `dueno` o `contador`. 403 `PERMISO_DENEGADO` |
| 3 | Un vínculo revocado/desvinculado conservaba la nota `PENDIENTE_AUTORIZACION` y reaparecía como "invitación pendiente" | aceptar → nota `AUTORIZADA`; desvincular → `DESVINCULADA` |
| 4 | `permisos` del body sin validar | `normalizarPermisoContador`: valor fuera de catálogo → `lectura_fiscal` |
| 5 | DoD de test: faltaba 403 en export y "solo ve tras aceptación" | `__tests__/contador/g04-estudio-consent-semaforo.test.ts` |

## Decisiones (opción más estricta)

- Roles: solo el dueño consiente/revoca; para el lado estudio también el rol `contador`. Gerente queda afuera.
- El cliente siempre otorga `lectura_fiscal` (mínimo) aunque el estudio haya pedido `full_ro`.
- Con plan `authorized` el trial vencido no cuenta (evita rojo permanente en clientes que ya pagan).

## Residuales (no implementados)

- La lectura (`resumen`, `export-iva`) sigue permitida a cualquier rol del estudio con vínculo activo; el campo `permisos` no discrimina `export` vs `lectura_fiscal` (el texto de la UI promete lectura + export con `lectura_fiscal`). Decisión de producto.
- Sin log de auditoría de exportaciones del estudio ni rate limit en `invitar` (permite spamear invitaciones pendientes a cualquier empresaId).
- `invitar` y `autorizar_estudio` distinguen "no existe" de "existe" (enumeración de ids/CUIT).
- La UI no muestra todavía `motivos`/`planEstado` (la API los expone).
