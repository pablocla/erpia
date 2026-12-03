# Prompt Grok — validar informes y reportes impositivos, fiscales y contables

> Pegar el bloque al inicio de una sesión Grok Build.
> Este brief no es de estilo. El pulido visual está en `PROMPT_GROK_ESTILO_LINEAL.md`.
> Acá se valida que la generación de informes diga la verdad y se pueda descargar.

```text
Sos Grok Build en el monolito Claver (Next.js 15, Prisma, es-AR, AFIP).

TRABAJO ÚNICO: validar la generación de informes y de reportes impositivos,
fiscales y contables. Decí cómo está cada uno: sirve, miente, o no tiene pantalla.

No rediseñes. No sumes regímenes nuevos. No toques marketing ni Cloud.
Si encontrás un archivo que se descarga con otro contenido, un total que no
cierra, o datos de otra empresa, eso sí se corrige.

Leé el código antes de opinar. La foto de abajo es el mapa al 2026-12-03.
Confirmala. Si el código cambió, gana el código.

════════════════════════════════════════
0) QUÉ TIENE QUE SER VERDAD
════════════════════════════════════════
Un informe está bien solo si se cumplen las cuatro:

1. Sale de datos de ESA empresa (whereEmpresa / empresaId del token).
   Prohibido el fallback empresaId ?? 1.
2. El archivo descargado es el que el botón promete (nombre, formato, columnas).
3. Los totales cierran: neto + IVA + percepciones = total del comprobante,
   y la suma del libro = la liquidación del período.
4. El período (mes/año o desde/hasta) que eligió el usuario es el que se filtra.

Montos en ARS, fechas dd/mm/yyyy en pantalla, ISO en el wire.
No inventes cifras de demo para “llenar” un reporte fiscal.

════════════════════════════════════════
1) CÓMO ESTÁ HOY (mapa)
════════════════════════════════════════

A) Impuestos — pantalla y archivo, en general conectados
Rutas UI: app/dashboard/impuestos/
  page.tsx              liquidación IVA del mes + CSV libros + TXT presentación
  presentacion/         CSV libros + Libro IVA Digital (RG 4597)
  pre-presentacion/     checklist + ZIP pack contador
  citi/                 CITI ventas/compras
  sicore/               TXT SIAP
  iibb/                 DDJJ (ARBA, AGIP, provincial)
  tes/                  TES
  padron/               importación de padrón (no es un informe de salida)

APIs: app/api/impuestos/
  iva, libro-iva-ventas, libro-iva-compras, libro-iva-digital,
  presentacion-afip, pack-contador, citi, sicore, iibb, sifere/exportar,
  percepciones, retenciones/calcular, liquidaciones, pre-presentacion

Servicios: lib/impuestos/
  iva-service.ts, citi-service.ts, sicore-service.ts, iibb-service.ts,
  sifere-export-service.ts, pack-contador-service.ts

Pack contador (GET /api/impuestos/pack-contador?mes&anio) arma un ZIP con:
  README.txt, resumen_pack.html, libro_diario.csv,
  libro_iva_ventas.csv, libro_iva_compras.csv, resumen_iva.txt,
  sicore_siap.txt, retenciones_detalle.csv, checklist_pre_presentacion.json
No incluye CITI, SIFERE, balance ni estado de resultados.

También: GET /api/contador/clientes/[empresaId]/export-iva
  (pack o citi, para el contador de otra empresa — revisar que el caller
  tenga derecho sobre ese empresaId).

B) Contabilidad — libros sí, estados formales a medias
UI: app/dashboard/contabilidad/
  page.tsx            asientos, libro mayor, sumas y saldos, export CSV
  balance/page.tsx    clasifica sumas y saldos por prefijo 1.–5.
                      NO llama a /api/contabilidad/balance-general
  plan-cuentas, periodos, inflacion, cierre-mensual, centros-costo, activos-fijos

APIs que existen y la UI de dashboard NO usa:
  GET /api/contabilidad/balance-general?fechaCorte
  GET /api/contabilidad/estado-resultados?fechaDesde&fechaHasta
  GET/POST /api/contabilidad/cierre-ejercicio
      (el service tiene refundición en lib/contabilidad/estados-financieros-service.ts)
  GET /api/contabilidad/liquidacion-iva

Export roto a confirmar:
  app/dashboard/contabilidad/balance/page.tsx baja
  GET /api/contabilidad/exportar-csv?tipo=balance
  y nombra el archivo balance-general-….csv.
  app/api/contabilidad/exportar-csv/route.ts ignora "tipo",
  exige fechaDesde y fechaHasta, y solo exporta asientos
  (AsientoService.exportarAsientosCSV).
  La pantalla de contabilidad general tiene el mismo export.

C) Informes operativos — otro motor, no es el fiscal
UI: /dashboard/reportes, /plantillas, /explorar, /dashboards/[id]
    y /dashboard/configuracion/reportes/[id]
APIs: /api/reporting/execute, /catalog, /definitions, /templates, /dashboards
      POST /api/reporting/export → xlsx (exige entitlement de sheets)
      /api/reportes/render, /api/reportes/plantillas
      /api/reportes/fiscal/libro-iva-ventas
      GET /api/estadisticas/export?tipo=libro-iva-ventas|libro-iva-compras|facturas|compras|…
      GET /api/export (clientes, productos, facturas, compras)
Esto es el explorador de reportes guardados. No reemplaza al libro IVA ni al pack.

D) Hallazgos ya vistos en código (validar, no dar por cerrados)
- Varias rutas de contabilidad usan verificarToken y empresaId ?? 1
  (balance-general, estado-resultados, cierre-ejercicio, exportar-csv).
  Las de impuestos nuevas usan getAuthContext. Unificar al guard de empresa.
- app/api/impuestos/sifere/exportar/route.ts arma registros con comentario
  "Datos simulados / reales" y un ejemplo CABA coeficiente 0.6.
  Si sigue así, el TXT SIFERE no es presentable.
- balance/page.tsx hace fetch() pelado, sin authFetch.
- El diagnóstico interno (app/dashboard/capacitacion/diagnostico) ya marca
  “falta balance sheet y P&L” y “no hay asiento de refundición en la UI”.
  Las APIs existen. Falta ver si calculan bien y si alguien puede llegar.

════════════════════════════════════════
2) CÓMO VALIDAR
════════════════════════════════════════
Por cada informe de la lista de abajo, hacé esto:

1. Abrí la pantalla. Generá con un período concreto.
2. Seguí el botón hasta el service. Anotá query, filtro de empresa y de fecha.
3. Si hay descarga, guardá el archivo y leé las primeras líneas y los totales.
4. Compará ese total con el JSON de la liquidación del mismo mes.
5. Clasificá: OK / PARCIAL / ROTO / SIN PANTALLA / DATOS SIMULADOS.

Lista mínima:
Impuestos
- Liquidación IVA mensual (/dashboard/impuestos)
- Libro IVA ventas CSV y compras CSV
- Libro IVA Digital ventas, compras y alícuotas
- TXT presentación AFIP
- CITI ventas y compras
- SICORE TXT
- Retenciones del período (dentro del pack)
- IIBB DDJJ
- SIFERE CM03
- Pack contador ZIP (que cada archivo de adentro tenga filas del mismo mes)

Contables
- Libro diario (dentro del pack y en /dashboard/contabilidad)
- Libro mayor de una cuenta
- Sumas y saldos
- Balance general (API vs lo que muestra /dashboard/contabilidad/balance)
- Estado de resultados (API, sin pantalla)
- Cierre de ejercicio / refundición (API, sin pantalla de generación)
- Export CSV de asientos, con fechas, y el botón que hoy dice balance

Operativos (solo humo: que ejecuten y exporten, sin auditar cada plantilla)
- Un reporte guardado en /dashboard/reportes → explorar → export xlsx
- /api/estadisticas/export tipo libro-iva-ventas, mismo período que el libro fiscal,
  y que los totales no discrepen

No hace falta recorrido de los 40 módulos. Si un informe no está en esta lista,
no lo inventes.

════════════════════════════════════════
3) QUÉ SÍ CORREGIR SI LA VALIDACIÓN LO MUESTRA
════════════════════════════════════════
- Export que promete balance y entrega otra cosa, o que falla por falta de fechas.
- empresaId ?? 1 en cualquier route de este mapa. Pasar a getAuthContext + empresa del token.
- SIFERE (u otro régimen) que escribe coeficientes fijos en vez de leer ventas del período.
- Un libro que mezcla empresas o ignora el mes elegido.
- Botón de descarga que no manda el token.

No hagas:
- Un diseñador de reportes nuevo.
- PDF lindo si hoy el contrato es CSV/TXT/ZIP.
- Balance “de brochure” con números de ejemplo.
- Cambios de estilo (eso es el otro prompt).

Si falta pantalla para un API que ya calcula bien (balance general, estado de
resultados), no la construyas en esta pasada. Dejala anotada como SIN PANTALLA.
Solo implementala si el usuario lo pide después del informe.

════════════════════════════════════════
4) ENTREGABLE
════════════════════════════════════════
Un informe corto en el chat, en este formato. Sin ensayo.

| Informe | Ruta UI | API | Estado | Evidencia |
| Liquidación IVA | … | … | OK / PARCIAL / ROTO / SIN PANTALLA / SIMULADO | qué comparaste |

Después, tres bloques:
- Rotos que corregiste (archivo + qué cambió + cómo lo probaste).
- Rotos que no corregiste y por qué.
- Sin pantalla, en orden: balance general, estado de resultados, cierre de ejercicio.

Si no pudiste generar contra una base con datos, decilo. No marques OK por leer el service.
```
