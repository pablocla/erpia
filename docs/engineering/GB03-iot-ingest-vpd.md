# GB-03 — Ingesta IoT por device key y VPD de cultivo

Los sensores publican telemetría sin JWT. La clave en claro se muestra una sola vez; en la base queda el SHA-256 dentro de `endpointConfig`. La UI de IoT y de cultivo regulado muestra el semáforo de sala (VPD).

## Dónde vive el hash

`DispositivoIoT.endpointConfig` es `String?`, no Json. No hay columnas `deviceKey` ni `salaId` (el schema no se toca).

- Si el string actual es un objeto JSON, se mergean las keys.
- Si es texto plano (topic MQTT, URL Modbus, etc.), se conserva en `{ "endpoint": "<texto>", ... }`.
- Campos: `deviceKeyHash` (sha256 hex), `deviceKeyRotatedAt` (ISO), `salaId` (`number | null`, opcional).

Rotar la key (`POST /api/iot/dispositivos/:id/key`) reemplaza el hash. La respuesta es `{ key, dispositivoId, rotatedAt }` y no se vuelve a mostrar. El `GET` autenticado de dispositivos sigue devolviendo `endpointConfig`, así que el hash (no la clave) llega al usuario de la empresa.

`salaId` se puede mandar en el body de la rotación. Si viene un id, tiene que ser una `AgroCannabisSala` de la misma empresa. No hay FK: el número vive solo en el JSON.

## POST /api/iot/ingest

Ruta pública en `middleware.ts` como `"/api/iot/ingest"` (match por `startsWith`). No usar el prefijo `/api/iot`: abriría dispositivos, lecturas y alertas.

Auth: header `X-Device-Key` + body `codigo`. Sin Bearer. El `codigo` es `@unique` global: se busca el dispositivo y se compara el hash con `timingSafeEqual`. Clave ausente, dispositivo inexistente o hash distinto → **401** (mismo mensaje, no se enumera el código). Dispositivo inactivo → **403**.

Body (zod), una lectura o batch:

```json
{
  "codigo": "SALA-1",
  "idempotencyKey": "opcional",
  "timestamp": "2026-06-01T15:04:05.100Z",
  "temperatura": 24.5,
  "humedad": 55
}
```

o `{ "codigo", "lecturas": [ { ...métricas, "timestamp"? } ] }` con largo **1..20**. Más de 20 → **400** antes de tocar la base. Si viene `lecturas`, las métricas de la raíz se ignoran.

| Métrica | Unidad |
| --- | --- |
| temperatura | °C |
| humedad | % |
| co2 | ppm |
| ph | pH |
| ec | mS/cm |
| ppfd | µmol/m²/s |
| humedad_sustrato | % |
| energia | kWh |
| peso | kg |

Cada métrica presente crea una fila de `LecturaIoT`. Si el valor pasa `umbralCritico*` → `AlertaIoT` nivel `critical`; si pasa `umbralAlerta*` → `warning`. Los umbrales son los del dispositivo (un solo juego, no por métrica). No se abre otra alerta igual: mismo dispositivo, `tipo: "umbral"`, mismo nivel, `resuelta: false`.

Idempotencia: si viene `idempotencyKey` o un timestamp de cliente, y **todas** las métricas del batch ya existen para ese dispositivo + unidad + valor + timestamp truncado al segundo, responde **200** `{ "idempotent": true }` y no inserta de nuevo. Igual actualiza `ultimaConexion`. Sin timestamp, el reintento solo coincide si cae en el mismo segundo de reloj del servidor. Alta nueva → **201** `{ ok, idempotent: false, dispositivoId, insertadas, alertas }`.

Cupo: **30 req / 60 s por código**, también con clave inválida, antes de leer la base. **429** y `Retry-After`. El contador es un `Map` del proceso.

## VPD y semáforo

`lib/iot/vpd-cannabis.ts` (sin I/O):

```
svp(t) = 0.6108 * exp(17.27 * t / (t + 237.3))
VPD = max(0, svp(temp + offset) - svp(temp) * HR/100)
offset de hoja por defecto = -2 °C, redondeo a 3 decimales
```

Caso fijo: 25 °C y 60 % HR → **0,909 kPa**.

`evaluarAmbienteSala(etapa, lectura)` con etapas `esqueje | vegetativo | floracion | secado`.

| Etapa | Temp | HR | VPD | CO₂ | pH | EC |
| --- | --- | --- | --- | --- | --- | --- |
| esqueje | 22–26 | 70–80 | 0,4–0,8 | 400–800 | 5,8–6,2 | 0,4–0,8 |
| vegetativo | 24–28 | 55–70 | 0,8–1,2 | 800–1200 | 5,8–6,2 | 1,0–1,6 |
| floracion | 22–26 | 45–55 | 1,2–1,6 | 800–1500 | 6,0–6,3 | 1,4–2,2 |
| secado | 18–20 | 55–65 | 0,8–1,2 | — | — | — |

Semáforo: `optimo` si todo lo aplicable está en rango; `alerta` si el desvío es chico (hasta 2 °C, 5 puntos de HR, o 10 % relativo en VPD/CO₂/pH/EC); `critico` si se pasa de eso. En secado, **HR > 65 es crítico siempre** (`bajar humedad bajo 65% para evitar botrytis`), aunque entre en la tolerancia de 5 puntos. pH, EC y CO₂ no aplican al secado.

Con offset −2 °C, el punto más seco del rango de secado (20 °C / 55 % HR) da VPD ≈ 0,778 kPa, apenas bajo 0,8. El semáforo queda en alerta: el rango publicado no llega a óptimo con esta fórmula.

## Demo en la UI

`components/iot/ambiente-sala-card.tsx` está en `/dashboard/iot` y en `/dashboard/agro/cannabis`. El botón **Simular lectura de sensor** llama a `POST /api/iot/simular` con JWT (no pega a `/api/iot/ingest` desde el browser). Si hay un dispositivo de la empresa, guarda la lectura de demo; si no hay, calcula el VPD y lo dice. Sin dispositivos, empty state.

## Auditoría de guards

`npm run audit:guards` marca la ruta como *without auth guard* porque el archivo no llama a `getAuthContext` / `withAuthAndTenant` (la auth es la device key; no se agrega el string de adorno). El exit code sigue en 0: el script solo falla en handlers de `pos/` y `caja/`, y en config crítico (`config/maestros`, plan de cuentas, etc.). La rotación de key y `POST /api/iot/simular` sí usan `getAuthContext` + `whereEmpresa`.

## Residuales

- El rate limit es por instancia. En serverless no es un cupo global; un atacante puede repartir fuerza bruta entre réplicas.
- `codigo` es único en toda la base, no por empresa. El aislamiento es el hash de ese dispositivo: la key de otro sensor no matchea. Quien tenga la key del dispositivo puede publicar, sin JWT de la empresa.
- No hay sala en el schema. `salaId` es un número dentro del JSON, no una relación.
- Humedad de aire y de sustrato comparten la unidad `%`. La tarjeta en vivo toma la última lectura en `%`.
- Una sola alerta abierta por nivel (`warning` o `critical`) y dispositivo: `AlertaIoT` no tiene columna de métrica, así que un segundo umbral del mismo nivel no abre otra fila hasta resolver la primera.
- El hash viaja en el `GET` autenticado de dispositivos porque `endpointConfig` se devuelve entero.
