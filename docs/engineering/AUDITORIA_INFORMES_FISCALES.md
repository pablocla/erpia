# Auditoría de informes — correcciones para el bot

> Pegar este archivo al inicio de una sesión Grok Build.
> Fecha de la auditoría: 2026-12-03.
> Alcance: generación de informes impositivos, fiscales y contables del software (`/dashboard/impuestos`, `/dashboard/contabilidad`, APIs y services de esos informes).
> No es un rediseño. No es el brief de estilo (`PROMPT_GROK_ESTILO_LINEAL.md`).

```text
Sos Grok Build en el monolito Claver (Next.js 15, Prisma, es-AR).

Trabajo: corregir SOLO los hallazgos de este archivo, en el orden P0 → P1 → P2.
No agregues regímenes, no cambies el ancho de campos AFIP “porque parece”,
no restylees, no toques marketing ni Cloud.

Regla de verdad:
1. Todo informe sale de la empresa del token (getAuthContext). Prohibido empresaId ?? 1 y listar(1).
2. El archivo descargado es el que el botón nombra.
3. Si no hay datos del período, respondé 404/400 con mensaje. No bajes un TXT de ejemplo.
4. Un asiento contable sin movimientos es una mentira. No lo crees.

Al terminar, dejá una tabla Informe | Estado | Qué cambiaste | Cómo lo probaste.
Si no hay base con facturas, no marques OK de totales. Marcá “código corregido, sin datos”.
```

## Ya corregido (no lo reviertas)

| Qué | Dónde | Cómo quedó |
|-----|--------|------------|
| Balance general real | `GET /api/contabilidad/balance-general`, `app/dashboard/contabilidad/balance/page.tsx` | Asientos de la empresa, clasificados por plan o por prefijo 1–5. CSV `tipo=balance-general`. |
| Estado de resultados | `GET /api/contabilidad/estado-resultados`, `app/dashboard/contabilidad/estado-resultados/page.tsx` | Pantalla nueva + CSV `tipo=estado-resultados`. |
| Export contable | `app/api/contabilidad/exportar-csv/route.ts` | `diario`, `mayor`, `balance` (sumas y saldos), `balance-general`, `estado-resultados`. Exige fechas donde corresponde. Filtra empresa. |
| Auth de esos informes | balance-general, estado-resultados, cierre-ejercicio, exportar-csv, periodos-fiscales | Sin `empresaId ?? 1`. |
| Refundición | `POST /api/contabilidad/cierre-mensual/refundicion` | Llama a `EstadosFinancierosService.cerrarEjercicio`. Si no hay ejercicio abierto, 400. No graba asiento vacío. |
| SIFERE CM03 | `app/api/impuestos/sifere/exportar/route.ts`, botón en `app/dashboard/impuestos/iibb/page.tsx` | Lee `PeriodoIIBB` de la empresa. Sin filas → 404. Jurisdicción sin código → 422. Ya no manda CABA 1.500.000 / ARBA 1.000.000. |
| Tests | `__tests__/contabilidad/armar-estados.test.ts` | 6 tests de balance, EERR y SIFERE. No los borres. Ampliá. |

## P0 — mienten o mezclan empresas

### 1. Libros IVA CSV y “presentación AFIP” sin empresa

La liquidación de pantalla sí filtra. La descarga no.

- `GET /api/impuestos/iva` pasa `ctx.auth.empresaId` a `calcularIVAPeriodo`.
- `app/api/impuestos/libro-iva-ventas/route.ts` llama `exportarLibroIVAVentasCSV(mes, anio)` **sin** empresa.
- `app/api/impuestos/libro-iva-compras/route.ts` igual.
- `app/api/impuestos/presentacion-afip/route.ts` llama `generarArchivoPresentacionAFIP(mes, anio)` **sin** empresa.
- En `lib/impuestos/iva-service.ts`, `generarLibroIVAVentas` / `Compras` hacen `empresaId ? { empresaId } : {}`. Sin id, traen **todas** las empresas.

Los botones de `app/dashboard/impuestos/page.tsx` y `app/dashboard/impuestos/presentacion/page.tsx` pegan a esas rutas.

Corrección:

- Esas tres rutas pasan a `getAuthContext`.
- Pasar `ctx.auth.empresaId` a todos los métodos del service.
- Si `empresaId` no viene, el service tira error. No uses `{}`.
- Test: dos empresas, mismo mes, el CSV de A no contiene el CUIT de un cliente de B.

### 2. El botón “Archivo presentación AFIP” no es un archivo AFIP

`IVAService.generarArchivoPresentacionAFIP` arma un resumen en texto y termina con:

`Nota: Use generarLibroIVADigitalVentas/Compras para archivo RG 4597 importable a AFIP.`

El botón de `/dashboard/impuestos` se llama “Archivo presentación AFIP” y baja ese resumen (`presentacion-iva-….txt`).

El Libro IVA Digital de verdad está en `GET /api/impuestos/libro-iva-digital` (sí filtra empresa) y en `/dashboard/impuestos/presentacion`.

Corrección:

- Renombrar el botón del resumen a “Resumen IVA del mes (no importable a AFIP)”.
- No lo presentes como archivo de presentación.
- No reescribas el diseño de registro RG 4597 en esta pasada.

### 3. DDJJ de IIBB ignora la empresa, y cerrar/presentar también

`GET /api/impuestos/iibb` con `formato=ddjj` llama `generarDDJJ(mes, anio)` sin empresa.
`generarDDJJ` llama `getLiquidacion(mes, anio)` sin empresa.
`cerrarPeriodo` y `marcarPresentado` hacen `updateMany` por mes/año/jurisdicción, sin `empresaId`.

`PeriodoIIBB` tiene `@@unique([mes, anio, jurisdiccion])` **sin** empresa (`prisma/schema.prisma`, model `PeriodoIIBB`). Dos empresas no pueden tener el mismo período. El cierre de una pisa a la otra.

Corrección:

- `generarDDJJ(mes, anio, empresaId)` y que `getLiquidacion` siempre reciba empresa.
- `cerrarPeriodo` / `marcarPresentado` filtran `empresaId`.
- Migración: unique `(empresaId, mes, anio, jurisdiccion)`. `empresaId` deja de ser opcional en filas nuevas.
- Si ya hay filas duplicadas o `empresaId` null, **no** migres a ciegas: listá los choques y parate. No borres períodos.

### 4. Percepciones de todas las empresas

`app/api/impuestos/percepciones/route.ts` autentica con `verificarToken` y consulta `factura` / `compra` **sin** `empresaId`. El rango de compras usa `createdAt` y el de ventas también. Las compras fiscales se fechan por `fecha` en el libro IVA: unificá el criterio con `IVAService.generarLibroIVACompras` (campo `fecha`).

Corrección: `getAuthContext` + `where: { empresaId }` en ambas consultas.

### 5. Activos fijos clavados en la empresa 1, y la pantalla no manda token

- `app/api/contabilidad/activos-fijos/route.ts` `listar(1, …)` y `correrDepreciacionMensual(mes, anio)` sin empresa (el default del service es `DEFAULT_EMPRESA_ID = 1`).
- `obtener(id)` no comprueba que el activo sea de la empresa. Cualquier id se lee.
- `app/dashboard/contabilidad/activos-fijos/page.tsx` hace `fetch` sin `Authorization`. Con el guard actual responde 401 o, si alguien afloja el guard, muestra la empresa 1.

Corrección:

- Ruta con `getAuthContext`. `listar`, `crear`, `depreciar`, `baja` y `cuadro` reciben `ctx.auth.empresaId`.
- `obtener` y `baja` exigen `activo.empresaId === empresaId`. Si no, 404.
- Sacá el default `1` de `lib/contabilidad/activo-fijo-service.ts`. Sin empresa, error.
- La página usa `authFetch` de `@/lib/stores` en todos los `fetch` de esa pantalla.

### 6. Liquidación contable de IVA no puede correr

`POST /api/contabilidad/liquidacion-iva` no pasa empresa a `generarAsientoLiquidacionIVA`. El service, si no hay empresa, tira `empresaId es requerido para liquidar IVA`. La ruta lo convierte en 500 genérico.

Corrección: `getAuthContext` y pasar `ctx.auth.empresaId`. No abras pantalla nueva.

### 7. Cierre mensual sigue inventando asientos

En `app/api/contabilidad/cierre-mensual/[action]/route.ts`:

- `amortizaciones` crea un asiento **sin movimientos** (“Simulamos la generación del asiento”).
- `diferencia-cambio` igual.

Eso ensucia el balance general que ahora sí lee asientos.

Corrección:

- `amortizaciones`: llamar a `activoFijoService.correrDepreciacionMensual(mes, anio, empresaId)` con el mes pedido en el body. Si el body no trae mes/año, 400. No crees el asiento vacío.
- `diferencia-cambio`: si no hay service que calcule diferencia real, respondé **501** `{ error: "Diferencia de cambio no implementada" }` y sacá el paso de la UI (`app/dashboard/contabilidad/cierre-mensual/page.tsx`) o dejalo deshabilitado con ese texto. No grabes asiento hueco.

## P1 — el archivo no es el régimen, o el total no es el del libro

### 8. Libro IVA Digital de compras: campos dudosos

`generarLibroIVADigitalCompras` en `lib/impuestos/iva-service.ts`:

- `cuitEmisor` va fijo `00000000000`.
- Percepciones de IIBB salen de `reg.retenciones`, no de percepciones.
- `cantAlic` va fijo en 1.
- El switch de `app/api/impuestos/libro-iva-digital/route.ts` no tiene alícuotas de compras. El botón “alícuotas” de presentación solo pide ventas.

No reescribas el diseño de registro de memoria. Hacé esto:

- Leé el diseño RG 4597 / Libro IVA Digital vigente (comprobantes y alícuotas, ventas y compras) y compará campo por campo con `generarLibroIVADigitalVentas`, `…AlicuotasVentas` y `…Compras`.
- Corregí solo el campo que no coincida con el diseño, con un test de una línea de longitud fija.
- Agregá `tipo=alicuotas` de compras si el diseño lo exige y la pantalla de presentación lo ofrece. Si la pantalla dice “alícuotas” y solo baja ventas, el botón de compras tiene que decirlo.

### 9. Dos libros de ventas no usan la misma fecha

- Libro IVA / CITI filtran `factura.createdAt`.
- `app/api/reportes/fiscal/libro-iva-ventas/route.ts` filtra `fechaCAE`.

Una factura emitida el 31 y con CAE el 1 del mes siguiente cae en períodos distintos.

Corrección: un solo criterio, documentado en los tres (`iva-service`, `citi-service`, reporte fiscal). Preferí la fecha fiscal del comprobante (`fecha` / `fechaCAE` si existe y si no `createdAt`). El mismo criterio en ventas y en el total de la liquidación IVA. Compras siguen por `compra.fecha`.

### 10. SIFERE: retenciones en cero y coeficiente que no es el del CM05

`periodosARegistrosSifere` pone `retencionesSufridas: 0` porque `PeriodoIIBB` no tiene esa columna. El coeficiente que escribe es “base de la jurisdicción / base total del mes”, no el coeficiente unificado de Convenio Multilateral.

No inventes coeficientes. Corrección permitida:

- Si hay retenciones sufridas de IIBB por jurisdicción y período en otra tabla, sumalas.
- Si no hay, dejá 0 y no lo disimules dentro del ancho fijo.
- No cambies el layout de `generarArchivoPlanoSIFERE_CM03` salvo que contrastes el diseño CM03 de COMARB y un campo no entre. Anotá la fuente.

### 11. Pack contador incompleto, pero honesto si cada archivo filtra

`lib/impuestos/pack-contador-service.ts` incluye libro diario, libros IVA CSV, resumen IVA, SICORE, retenciones y checklist. No incluye CITI, SIFERE, balance ni estado de resultados.

Después del P0, el CSV del pack tiene que usar el mismo `empresaId` (ya se lo pasa). Verificá que el libro diario del ZIP sea solo de esa empresa y de ese mes (`obtenerLibroDiario` ya recibe empresa). No agregues CITI al ZIP en esta pasada. En el `README.txt` del ZIP listá qué **no** incluye, para que el contador no lo presente como DDJJ única.

### 12. CITI incluye anuladas al revés que el libro

`generarCITIVentas` usa `estado: { not: "anulada" }`. El libro IVA usa `estado: "emitida"`. Notas de crédito y comprobantes en borrador pueden entrar a uno y no al otro.

Corrección: misma población que el libro (emitidos del período, incluida la NC si el libro la incluye). Un test con una factura `borrador` que no aparezca en ninguno.

### 13. Roles que no pueden cerrar IIBB

`POST /api/impuestos/iibb` solo deja `administrador` y `contador`. `dueno` / `propietario` quedan afuera. Alineá con `canManageUsers` o con la lista real de roles fiscales del repo (`lib/auth/admin-roles.ts` y el rol `contador`). No abras el cierre a cualquier usuario.

## P2 — pantalla o contrato flojo

### 14. Balance: el selector es un rango y el informe es un corte

`app/dashboard/contabilidad/balance/page.tsx` manda solo `fechaCorte` = fin del rango (`to`, o `from`, o hoy). El usuario puede creer que filtró un desde-hasta.

Corrección de copy: “Corte al”. No cambies la fórmula del balance (es acumulado a una fecha). El estado de resultados sí es un rango: dejalo así.

### 15. Sumas y saldos no tienen fechas

`obtenerBalanceSumas(empresaId)` suma todos los movimientos de la empresa, sin corte. El botón “Exportar CSV” de la pestaña balance en `app/dashboard/contabilidad/page.tsx` manda `desde`/`hasta` y el export de tipo `balance` los ignora.

Corrección: `obtenerBalanceSumas(empresaId, fechaHasta?)` con `asiento.fecha <= fechaHasta` cuando viene la fecha. El CSV de sumas usa ese corte. No lo llames balance general.

### 16. Pantallas contables sin token

Estos `fetch` no usan `authFetch`. Si el token va en header y no en cookie, la pantalla falla o queda a medias:

- `app/dashboard/contabilidad/inflacion/page.tsx`
- `app/dashboard/contabilidad/centros-costo/page.tsx`
- `app/dashboard/contabilidad/activos-fijos/page.tsx` (también P0)
- `app/dashboard/contabilidad/periodos/page.tsx` (revisar que el header sea el mismo que `authFetch`)
- `app/dashboard/impuestos/citi/page.tsx`

Pasá esos llamados a `authFetch`. No cambies el layout.

### 17. Explorador de reportes (no es el fiscal)

`/dashboard/reportes` y `POST /api/reporting/export` son el motor de planillas (Excel, entitlement). No lo unifiques con el libro IVA. Solo comprobá que `executeReport` filtra `empresaId`. Si una fuente del catálogo no filtra, cerrá esa fuente o agregá el filtro. No diseñes reportes nuevos.

`GET /api/estadisticas/export?tipo=libro-iva-ventas` sí recibe empresa. Después del punto 9, sus totales tienen que poder compararse con el libro fiscal del mismo período. Si el export arma otro CSV distinto, documentá las columnas en el propio CSV (fila de encabezado), no dupliques lógica: llamá a `IVAService` si el tipo es libro IVA.

## Qué no hacer

- No borres `/dashboard/contabilidad/estado-resultados` ni el botón SIFERE.
- No vuelvas a poner coeficientes de ejemplo en SIFERE.
- No crees asientos de amortización o diferencia de cambio vacíos “para que el asistente avance”.
- No cambies `prisma` unique de IIBB si hay filas que chocan: reportá y parate.
- No reescribas RG 4597 entero. Un campo, un test, una fuente.
- No toques estilo, landings, Cloud ni portales.
- No hagas commit salvo que el usuario lo pida en el chat.

## Orden

1. P0.1 libros IVA + presentación (empresa) y P0.2 nombre del botón.
2. P0.4 percepciones.
3. P0.5 activos fijos (API, service, página).
4. P0.6 liquidación IVA contable.
5. P0.7 dejar de grabar asientos vacíos en el cierre mensual.
6. P0.3 IIBB empresa + migración solo si no hay choques.
7. P1.9 fecha única de comprobante, P1.12 población CITI, P1.8 solo con diseño a la vista.
8. P2.15 sumas y saldos con corte, P2.16 authFetch, P2.14 copy del balance.
9. P1.10 y P1.11 como nota honesta, sin inventar datos.
10. Tests nuevos al lado de `__tests__/contabilidad/armar-estados.test.ts` y `__tests__/impuestos/`.

## Hecho cuando

- Un grep de `exportarLibroIVA` y `generarArchivoPresentacionAFIP` en `app/api` muestra el `empresaId` del token en cada llamada.
- `listar(1` y `DEFAULT_EMPRESA_ID` no se usan en el camino de activos fijos.
- `cierre-mensual` no crea asientos sin movimientos.
- DDJJ IIBB y percepciones filtran empresa.
- El botón de `/dashboard/impuestos` no dice “presentación AFIP” si el archivo no se importa.
- Los tests nuevos cubren: libro de dos empresas, activo de otra empresa da 404, SIFERE sin períodos no devuelve el TXT de ejemplo (ese último ya está).
- Decí qué ruta no pudiste pegarle con una sesión real.
