# POS — PIN de cajero hasheado + rate limit

Rama `fix/pos-pin-hash` (base `origin/main` ca0c8bb). Sin push, sin schema ni migraciones.

## Qué había

- `app/api/pos/auth/pin/route.ts:18-25`: buscaba `prisma.usuario.findFirst({ where: { empresaId, pinCode, activo: true } })`,
  o sea comparaba `Usuario.pinCode` **en texto plano** por igualdad. Sin rate limit.
- `prisma/schema.prisma:752`: `Usuario.pinCode String?` (sin límite de largo → admite un hash bcrypt de 60 caracteres).
- No hay otro código que escriba o lea `Usuario.pinCode`: no hay alta/edición de PIN en
  `app/api/usuarios/*` ni `app/api/config/usuarios` (sus `select` no incluyen `pinCode`), ni seeds, ni SQL.
  Los `pinCode` de hotelería/cerraduras (`schema:7876`, `llaves_digitales`) son otra cosa (llaves de habitación).
- `components/pos/pin-overlay.tsx:38` llama a la ruta; ante cualquier error muestra "PIN Incorrecto".

## Qué se hizo

- `lib/pos/pin-cajero.ts`: `esHashBcrypt` (regex `^\$2[aby]?\$\d{2}\$...`, 60 caracteres), `hashearPin` (bcryptjs, 10 rounds),
  `verificarPinGuardado` (bcrypt.compare si es hash; comparación en tiempo constante si es texto plano),
  `buscarUsuarioPorPin` (recorre los usuarios activos **de la empresa** con PIN cargado; los hashes llevan salt, no se
  puede buscar por igualdad), `migrarPinAHash` (updateMany condicionado al valor plano leído),
  rate limit con LogActividad (`accion = pos_pin_fallido`, `modulo = pos`, por `usuarioId` de la sesión, 15 min).
- `app/api/pos/auth/pin/route.ts`: getAuthContext; PIN requerido → 400; 5 fallos → 429 + `Retry-After: 900`;
  PIN que no coincide → 401 + log del fallo (sin el PIN); PIN plano que coincide → se guarda hasheado en ese login
  (best-effort: si falla la escritura, el login igual responde); respuesta igual que antes
  (`success`, `token`, `usuario {id, nombre, email, rol, empresaId}`), sin PIN ni hash. Token con el mismo formato
  (`AuthService.generarToken`), sesiones existentes intactas.

## Rate limit y G-03

G-03 (`feat/g03-descuento-supervisor`) tiene el mismo esquema (5 / 15 min, conteo en LogActividad con
`pin_supervisor_fallido`) pero **no está en main**. Se replicó lo mínimo acá con otra acción (`pos_pin_fallido`)
para no depender de esa rama ni mezclar contadores. **Después del merge de G-03: unificar** ambos en un helper común.

Semántica igual a G-03: los 5 fallos responden 401; desde el 6º intento dentro de la ventana → 429.

## Decisiones

- Contador por usuario solicitante (el de la sesión), igual que G-03. El endpoint exige sesión.
- PIN duplicado entre dos usuarios de la misma empresa: se elige el de menor id (antes `findFirst` sin orden).
- `pinCode` no numérico como objeto/array → 400.
- No se agregó endpoint para cargar/cambiar el PIN (no existía). Cuando se agregue debe usar `hashearPin`.

## Residuales

- `pin-overlay.tsx` muestra "PIN Incorrecto" también en 429 (no lee `error`/`codigo`).
- No hay UI/API para asignar el PIN: los PIN existentes se cargan por fuera y se migran al primer login correcto.
- Un PIN plano que nunca se vuelve a usar queda en texto plano hasta ese login (no hay migración masiva).
- El costo de bcrypt por intento crece con la cantidad de usuarios con PIN de la empresa (una comparación por candidato).
