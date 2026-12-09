# G-05 (CLV-07 polish) — `/tasar`

Estado en `main` (54bf7c8 / ca0c8bb): los 4 puntos del handoff estaban implementados en `app/tasar/page.tsx`
(`?q=`/`?marca=…`, QR en la placa, eventos Pixel, margen configurable) pero **sin tests** y con un parser frágil.
Esta rama no rehace nada: extrae la lógica a `lib/comercial/tasar-query.ts`, corrige el parser y agrega la cobertura.

## Cambios

- `lib/comercial/tasar-query.ts` (nuevo, puro):
  - `parseTasarQuery`: `?q=gol+2018`, `?marca=&modelo=&anio=&km=&margen=`. Año 1980–(año+1), km 0–2.000.000 y margen 5–40 se validan; lo inválido se ignora (antes un `anio=abc` llegaba a la API y daba 400).
  - **Fix de marca:** antes cualquier modelo de un solo token se asumía Volkswagen (`?q=corolla+2018` tasaba un "Volkswagen Corolla") y `q=gol trend` tomaba "gol" como marca. Ahora se deduce la marca de un catálogo de modelos populares AR (Gol→VW, Corolla→Toyota, Onix→Chevrolet, …), se aceptan alias (`vw`, `chevy`, `citroen`) y `peugeot 2008` se interpreta como modelo, no como año. Si el modelo es desconocido y no hay marca, **no se adivina** y no se dispara la tasación (se precarga el modelo y el usuario elige la marca).
  - `clampMargenToma` (input 5–40, vacío/0 → 17), `generarQrTasarDataUrl` (QR → `https://claver.com.ar/tasar`), constantes.
- `app/tasar/page.tsx`: usa el helper (sin cambios visuales). Se elimina `parseQuickQuery`.

## Tests

- `__tests__/go-live/g05-tasar-query.test.ts`: parser, validaciones, margen, QR (contenido codificado = URL pública), helper Pixel.
- `__tests__/go-live/g05-tasar-page.test.tsx` (jsdom): `ViewContent` al montar, auto-tasación por `?q=` / params completos, `Lead` al resultado, margen por query y default 17%, query incompleta no tasa.

No hay rutas privadas nuevas (el endpoint público `/api/public/tasar` no cambia; ya tiene rate limit), por lo que no aplican tests cross-tenant.

## Residuales

- El catálogo modelo→marca es acotado (modelos populares); lo desconocido cae al flujo manual.
- El QR de la placa apunta a `/tasar` sin UTM (según el handoff); sumar `?utm_source=placa` es trivial si se quiere atribuir.
- `Lead` se emite en cada tasación exitosa (incluida la automática por link).
