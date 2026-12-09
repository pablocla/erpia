# AFIP CAEA — resiliencia (hallazgos de G-10)

Rama `fix/afip-caea-resiliencia` sobre `test/g10-resiliencia-integraciones` (8611edd). Sin schema ni migraciones. Red de AFIP mockeada.
Tests: `__tests__/afip/caea-afip-fix.test.ts` (+ ajustes en `__tests__/g10/caea-resiliencia.test.ts`).

**Todo lo de abajo toca `lib/afip` o rutas AFIP: revisar antes de mergear.**

| # | Archivo / función | Qué cambia |
| --- | --- | --- |
| 1 | `lib/afip/caea-informar.ts` · `informarComprobantesCaeaPendientes` | Ya no filtra por `Empresa.caeaVigente` (ni corta si está vacío). Toma todas las facturas `modalidadAuth=CAEA`, `estado=caea_emitida`, `caea != null` y agrupa por `(puntoVenta, caea)`; cada comprobante se informa con **su** CAEA. Arregla las facturas de quincenas anteriores que quedaban sin informar. |
| 2 | `lib/afip/solicitar-cae-factura.ts` · `solicitarCaeFactura` (catch de error de red) + nuevo `verificarAutorizacionEnAfip`; `lib/afip/soap-client.tsx` · nuevo `consultarUltimoComprobanteEstricto` | Antes de caer a CAEA consulta `FECompUltimoAutorizado`. Si último < número → AFIP no autorizó → fallback CAEA como antes. Si último ≥ número → `FECompConsultar` recupera el código y se guarda (`emitida` + `cae`, o `caea_emitida` si `EmisionTipo=CAEA`). Si alguna consulta falla o es ambigua → **indeterminado**: `pendiente_cae`, sin CAEA. `consultarUltimoComprobante` original devuelve 0 ante error, por eso se agregó la variante estricta que propaga. `generarUrlQR` acepta `tipoCodAut` opcional (default `"E"`, sin cambio para los llamadores actuales). |
| 3 | `lib/afip/caea-informar.ts` | Claim condicional por comprobante: `updateMany({id, estado:"caea_emitida"} → "caea_informando")`; si `count=0` otro proceso lo tiene y se saltea. Éxito → `caea_informada`; error → vuelve a `caea_emitida`. Al inicio se liberan claims `caea_informando` con `updatedAt` > 15 min (proceso muerto). Sin schema: es un valor nuevo del string `estado`. |
| 4 | `lib/afip/caea-service.ts` · `informarComprobantesCAEA` + `esComprobanteYaInformado` | Si AFIP responde "ya fue informado/registrado" se cuenta como éxito (`yaInformados`) y la factura se marca `caea_informada`. Detección por texto de Observaciones/Errors. |
| 5 | `app/api/afip/caea/route.ts` · `POST` | Si `Empresa` ya tiene un CAEA de la quincena en curso (mismo `caeaPeriodo`+`caeaQuincena`) y no venció, lo devuelve (`yaOtorgado: true`) sin llamar a AFIP ni pisarlo. |
| 6 | `lib/afip/caea-config.ts` · `isAfipNetworkError` | Suma `ECONNRESET`, `EAI_AGAIN`, `ESOCKETTIMEDOUT`, `fetch failed`. |

## Decisión (punto 2)
Ante indeterminado se elige lo más seguro: **no** emitir con CAEA y dejar `pendiente_cae` para reintentar (la cola/cron vuelve a consultar AFIP). Costo: con AFIP caído de verdad y sin poder consultar, el comprobante queda pendiente en vez de salir con CAEA.

## Residuales
- `EmisionTipo` de `FECompConsultar` se interpreta como CAEA si empieza con "CAEA"; si AFIP usa otro literal, se guarda como CAE.
- "Ya informado" se detecta por texto; si AFIP usa otra redacción, sigue siendo error (y se libera el claim).
- El estado transitorio `caea_informando` no tiene etiqueta en `lib/ui/status-map` (se muestra crudo si alguien mira en ese instante).
- El claim es por fila con `updateMany`; no cubre el caso en que AFIP acepta y el proceso muere antes de marcar: al vencer el TTL se reintenta y ahí aplica el punto 4.
- Si dos procesos piden CAEA a AFIP a la vez cuando aún no hay uno guardado, ambos pueden llamar a `FECAEASolicitar` (AFIP devuelve el mismo CAEA para la quincena).