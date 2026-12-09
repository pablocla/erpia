# G-06 (CLV-09 polish) — saldo de Oficios: CuentaCobrar y referido `?ref=`

Rama `fix/g06-saldo-cc-ref` (desde origin/main ca0c8bb). Sin schema ni migraciones.

## 1. CuentaCobrar asociada al oficio — NO existe vínculo

- `OficioTrabajo` tiene `cuentaCorrienteId Int?` y `ventaId Int?` (`prisma/schema.prisma:8362-8363`), pero **ningún código los lee ni escribe** (`git grep` en `lib`/`app`: solo el schema y un fixture de test).
- `aprobarPresupuestoPublico` (`lib/oficios/oficios-service.ts:228-261`) solo cambia estado/monto/garantía: no crea CC.
- No hay `CuentaCobrar` con referencia a oficios; `CuentaCobrar` no tiene `empresaId` (se scopea por `cliente.empresaId`).
- Por lo tanto **no se actualiza ninguna CC** al confirmar el saldo (webhook MP, confirmar-saldo, cobrar-saldo manual). No se inventa un vínculo.

**Opción mínima propuesta (requiere decisión):** al aprobar el presupuesto, si el trabajo tiene `clienteId`, crear una `CuentaCobrar` por el saldo pendiente y guardar su id en `OficioTrabajo.cuentaCorrienteId` (campo ya existe, sin migración). Al confirmar el saldo, dentro de la misma transacción y con el mismo gate idempotente (`saldoPagado` false→true con `updateMany` condicional), sumar a `montoPagado` y recalcular `saldo`/`estado` de esa CC. Trabajos sin cliente no generan CC.

## 2. Referido `?ref=EMP_{empresaId}` — la atribución se perdía

- Footer: `app/p/trabajo/[token]/page.tsx:455` y `:463` → `/login/register?activar=oficios&ref=EMP_{empresaId}` (y `/f/servicios?ref=…`, que reenvía el `ref`).
- Registro: `app/login/register/page.tsx:25,198` manda `ref` al signup.
- Signup: `app/api/auth/signup/route.ts:144-153` llama `assignReferralToEmpresa`, que busca un `PartnerProfile` por `referralCode` (`lib/partners/affiliate-service.ts:19-25`). `EMP_9` no es código de partner → `assigned:false` → no se guarda nada. **Confirmado: se pierde.**

**Arreglo (mínimo, sin schema):** `lib/comercial/referido-empresa.ts`. Si el partner no se asignó, se reconoce `EMP_{id}` (regex estricta) y se crea `ParametroFiscal` de la empresa **nueva**: clave `signup_referido_empresa`, `valor` = id de la empresa referidora.
- El referidor debe existir, estar `activo` y sin `deletedAt`.
- Nadie se auto-refiere.
- First-touch: no se pisa un referido ya registrado.
- No toca `referredByPartnerId` ni genera comisiones.
- No expone datos nuevos: `empresa.id` ya viaja en la respuesta pública del trabajo.
- El signup por Google no procesa `ref` (residual).

**Desvío respecto del handoff:** pedía `?ref=${trabajo.empresaId}` (id pelado). Se mantiene `EMP_{id}` (ya en main): un id pelado podría coincidir con un `referralCode` de partner y atribuir comisiones a un partner ajeno. `EMP_` es un espacio de nombres propio.

## 3. Otros cambios

- `confirmar-saldo`: token inexistente → **404** (antes 400).

## Tests

`__tests__/go-live/g06-saldo-ref.test.ts` y `__tests__/go-live/g06-wiring.test.ts`:
confirmar-saldo (404, 400 sin payment_id, feliz, idempotente, pago no aprobado), pagar-saldo (404, feliz, 409), webhook (repetido, trabajo de otra empresa, transacción de otra empresa), CC no tocada, parser y registro del referido, cableado footer/signup.

## Residuales

- CC: ver propuesta.
- Google signup sin `ref`.
- Cualquiera puede poner `EMP_{id}` de otra empresa en su propio registro (auto-declarado); no genera dinero, solo métricas.
- El concepto de caja sigue `Saldo oficio — <título>` (no `Saldo Oficio #N`).
