# Boletín técnico — App PO-UI Angular embebida en Protheus (Inversiones)

**SKU:** `edge.investments`  
**Audiencia:** socio TOTVS que implanta en el AppServer del cliente.  
**Producto que este boletín implanta:** micro-app Angular + `@po-ui/ng-components`, servida por el AppServer y abierta desde el menú **SIGAFIN**.  
**No es** el showroom web de Claver (`/dashboard/protheus`). Ese front queda para la demo comercial. En el cliente, el tesorero no sale de Protheus.

**Fuentes REST ya compilables:** `data/protheus/advpl/edge/investments/`  
**Contrato que consume la app:** `CLVINV01.PRW` (este archivo es la especificación; no inventar campos).  
**Diccionario Z01/Z02/Z03, FINA100 y orden de compilación:** `docs/partners/BOLETIN_MVP_INVERSIONES_PROTHEUS.md` secciones 0 a 3. Este boletín no los repite: los da por publicados.

**Protheus mínimo:** 12.1.2310, módulo SIGAFIN, localización Argentina.  
**Parámetro:** `MV_CLVINV = .T.`

---

## 1. Qué corre dónde

```mermaid
flowchart LR
  subgraph menu["Menú SIGAFIN"]
    Fn["U_CLVINVAPP"]
  end
  subgraph http["AppServer HTTP estático"]
    Dist["web/app-invest/index.html\nAngular + PO-UI"]
  end
  subgraph rest["AppServer HTTPREST :8404"]
    API["CLVINV01\n/rest/api/claver/v1/investments/*"]
  end
  subgraph siga["System of record"]
    Z["Z01 Z02 Z03"]
    SA6["SA6"]
    FIN["FINA100 → SE5"]
    Job["JOBFINZ03\nvaluación diaria"]
  end

  Fn --> Dist
  Dist -->|"Bearer del usuario Protheus"| API
  API --> Z
  API --> SA6
  API -->|"alta ND / rescate NC+interés"| FIN
  Job --> Z
```

| Capa | Responsable | Qué hace |
|------|-------------|----------|
| Pantallas | App Angular PO-UI | Cartera, constituir, rescatar, bancos, movimientos, instrumentos |
| REST | `CLVINV01.PRW` | Lee y escribe. Única API que la app puede llamar |
| Alta / rescate contable | `MSExecAuto` FINA100 dentro del REST | ND al constituir; NC de capital y NC/ND de interés al rescatar |
| MVC AdvPL | `FINZINV.PRW` / `FINZRES.PRW` | Siguen existiendo para quien opere por SmartClient clásico. La app PO-UI **no** los llama |
| Mark-to-market | `JOBFINZ03.PRW` | Programa FWSchedule (ej. 18:30). La app solo lee Z03 |
| Identidad | Usuario Protheus del cliente | OAuth2 password grant contra el propio REST. Sin JWT de Claver, sin Vercel, sin Supabase |

Reglas que el front no puede violar porque el REST tampoco las viola:

- Nunca insertar en SE5. El movimiento bancario sale solo de FINA100.
- No hay PUT, PATCH ni DELETE. No se edita una tenencia ya grabada. No se borran instrumentos.
- Z01 se carga en el Configurador. La app los lista, no los crea.
- `saldo`, `pendiente` y `cbu` de bancos vuelven hoy en `0` / `""`. No mostrarlos como saldo real de SA6.
- `investId` de movimientos vuelve `""`. El filtro por operación en Movimientos es de pantalla (por texto de historial), no un query del REST.
- La filial la resuelve `xFilial()` del entorno del job REST (`PrepareIn` del `appserver.ini`). La app no manda un header de filial que el REST honre. Un combo de empresa/filial en pantalla mentiría.

---

## 2. Contrato REST (CLVINV01)

Base:

```
{REST}/api/claver/v1/investments
```

`{REST}` ejemplo on-prem: `http://SERVIDOR:8404/rest`  
Cloud: `https://rest-XXXX.totvscloud.com.br/rest`

Content-Type de POST: `application/json`.  
Auth: `Authorization: Bearer {access_token}` del token OAuth2 de **ese** AppServer (sección 4).  
Fechas: `yyyy-mm-dd`. Vacío si la fecha Protheus está en blanco.  
Montos: número JSON (no string con separador de miles).  
Moneda: `1` = ARS, `2` = USD. Cualquier otro valor lo graba el REST como `1`.  
Estado de tenencia que devuelve el API (palabra, no el código SX3): `activa` | `rescatada` | `cancelada`. En Z02 el código es `1` / `2` / `3`.  
Renta del instrumento (`renta`): `F` fija, `V` variable, `M` mixta.  
Origen de valuación: `A` API, `C` cálculo, `M` manual.

### 2.1 Health

`GET /health`

```json
{
  "ok": true,
  "sku": "edge.investments",
  "protheus": "12.1.2310",
  "mv": true,
  "tables": ["Z01", "Z02", "Z03", "SA6", "SE5"]
}
```

`mv: false` significa que `MV_CLVINV` no está prendido. La app puede mostrarlo en Ayuda; no bloquea los GET.

### 2.2 Instrumentos (Z01)

`GET /instruments` → `{ "items": Instrument[] }`

```json
{
  "id": "003",
  "desc": "Plazo fijo",
  "renta": "F",
  "usaApi": false,
  "natCap": "INVPF",
  "natInt": "INTPF"
}
```

| JSON | SX3 |
|------|-----|
| id | Z01_CODIGO |
| desc | Z01_DESCRI |
| renta | Z01_TIPO |
| usaApi | Z01_USAAPI = `1` |
| natCap / natInt | Z01_NATCAP / Z01_NATINT (FK SED) |

### 2.3 Bancos (SA6 de la filial)

`GET /banks` → `{ "items": Bank[] }`

```json
{
  "id": "001",
  "sa6": "001",
  "name": "GALICIA",
  "agencia": "0001",
  "cuenta": "1234567890",
  "cbu": "",
  "saldo": 0,
  "pendiente": 0
}
```

`id` es `A6_COD`. En el alta, si `agencia` o `cuenta` van vacías, el REST completa con SA6.

### 2.4 Cartera (Z02)

`GET /holdings` → `{ "items": Holding[], "total": number }`  
`GET /holdings/{id}` → un Holding, o **404** `{ "message": "holding no encontrada" }`

```json
{
  "id": "0000000001",
  "tipoId": "003",
  "ticker": "PF30",
  "nombre": "PF30",
  "bancoId": "001",
  "agencia": "0001",
  "cuenta": "1234567890",
  "capital": 1000000,
  "cantidad": 1,
  "preCom": 1000000,
  "tasa": 35,
  "inicio": "2026-09-23",
  "vence": "2026-10-23",
  "moneda": 1,
  "estado": "activa",
  "mtm": 1009589.04
}
```

`mtm` es el último `Z03_VALOR` de esa operación, o `capital` si todavía no corrió el job. `nombre` hoy repite el ticker. `id` es `Z02_NUMERO` (10 caracteres; el REST lo devuelve con `AllTrim`).

### 2.5 Valuación (Z03)

`GET /holdings/{id}/valuations` → `{ "items": Valuacion[] }`

```json
{
  "id": "0000000001-20260923",
  "investId": "0000000001",
  "fecha": "2026-09-23",
  "precio": 1009589.04,
  "valor": 1009589.04,
  "rtoDia": 9589.04,
  "origen": "C"
}
```

Solo lectura. Si el job no corrió, `items` es `[]` y la cartera igual muestra `mtm = capital`.

### 2.6 Movimientos (SE5 generado por FINA100)

`GET /asientos` → `{ "items": Movimiento[] }`

Filtro de servidor, fijo: historial que empieza con `Inversion`, `Rescate`, `Intereses` o `Perdida`. Orden `E5_DATA` descendente.

```json
{
  "id": "000001ND20260923",
  "fecha": "2026-09-23",
  "tipo": "ND",
  "valor": 1000000,
  "naturaleza": "INVPF",
  "histor": "Inversion PF30",
  "bancoId": "001",
  "investId": ""
}
```

`tipo` es el tipo de movimiento Protheus: `ND` o `NC`.

### 2.7 Constituir

`POST /holdings`

Body:

```json
{
  "tipoId": "003",
  "ticker": "PF30",
  "bancoId": "001",
  "capital": 1000000,
  "cantidad": 1,
  "tasa": 35,
  "moneda": 1,
  "inicio": "2026-09-23",
  "vence": "2026-10-23",
  "agencia": "",
  "cuenta": ""
}
```

Obligatorios que el REST valida: `ticker` no vacío, `capital > 0`, `bancoId` no vacío.  
`cantidad` ≤ 0 se graba como `1`. `preCom` lo calcula el servidor (`capital / cantidad`).  
`inicio` / `vence` sin guiones también se aceptan (`yyyyMMdd`).

Éxito:

```json
{ "ok": true, "id": "0000000001", "numeroLegacy": "0000000001", "estado": "activa" }
```

Error **400** (no graba Z02 si FINA100 rechaza el ND):

```json
{ "ok": false, "message": "ticker, capital y bancoId requeridos" }
```

Otros `message` posibles: `FINA100 rechazo el ND. Z02 no queda grabada.`

Efecto: un Z02 en estado `1` y un ND en el banco por el capital, historial `Inversion {ticker}`, naturaleza `Z01_NATCAP` (o `INV001` si el tipo no existe en Z01).

### 2.8 Rescatar

`POST /holdings/{id}/rescue`

```json
{ "total": 1030000, "fecha": "2026-10-23" }
```

`total` ≤ 0 o ausente: usa el último MTM (o el capital). `fecha` vacía: `dDataBase` del AppServer.

Éxito:

```json
{ "ok": true, "id": "0000000001", "estado": "rescatada", "resultado": 30000 }
```

`resultado` = `total − capital`. Si es positivo, FINA100 emite una NC de interés (`Intereses {ticker}`). Si es negativo, un ND (`Perdida financiera {ticker}`) por el valor absoluto. El capital siempre vuelve con una NC (`Rescate capital {ticker}`).

Error **400:**

| message | Cuándo |
|---------|--------|
| holding no encontrada | el id no está en la filial |
| ya rescatada | Z02_STATUS = 2 |
| FINA100 fallo NC capital | falló la NC de capital; la transacción se desarma |
| FINA100 fallo movimiento de interes | falló el interés; la transacción se desarma |

No hay rescate parcial. Una operación rescatada no se vuelve a abrir.

### 2.9 Lo que el API no tiene

No llamar, no stubbear como si existieran:

- alta o edición de Z01, Z03, SA6, SED
- anulación (status 3) por REST
- cotización PPI / BYMA
- saldo bancario
- eCheq, CT2, Fluig
- cualquier URL de `claver.com.ar`

---

## 3. Pantallas PO-UI

Menú de la micro-app, en lenguaje de tesorería (los códigos SX3 van solo a Ayuda):

| Ruta | Título | Componentes | Datos |
|------|--------|-------------|-------|
| `/cartera` | Cartera | `po-page-list`, `po-widget` × 3, filtros, `po-table` | GET holdings + instruments + banks |
| `/cartera/:id` | Detalle | `po-page-detail` o `po-page-default`, `po-chart` línea, `po-modal` rescate | GET holding + valuations |
| modal o `/constituir` | Constituir | `po-modal` + `po-dynamic-form` o combos | GET instruments + banks; POST holdings |
| `/bancos` | Bancos | `po-page-list` + `po-table` | GET banks. Sin columnas de saldo |
| `/movimientos` | Movimientos | `po-page-list` + `po-table` | GET asientos |
| `/instrumentos` | Instrumentos | `po-page-list` + `po-table` solo lectura | GET instruments |
| `/ayuda` | Ayuda | `po-page-default` estático | Sin API, salvo un health opcional |
| `/login` | Ingreso | `po-page-login` | POST `{REST}/api/oauth2/v1/token` |

Cartera, de arriba hacia abajo:

1. Tres widgets: capital de operaciones `activa`, suma de `mtm` activas, resultado latente (`mtm − capital`) de activas. Partir ARS y USD; no sumar monedas distintas en el mismo número.
2. Filtros locales: estado, moneda, tipo de instrumento, texto sobre ticker.
3. Tabla: número, ticker, instrumento, banco, inicio, vence, moneda, capital, MTM, estado. Acción de fila **Rescatar** solo si `estado === "activa"`. Clic en la fila abre el detalle.
4. Acción de página **Constituir**.
5. Vacío: “No hay inversiones en esta filial.” Error: el `message` del REST o el mapa HTTP de la sección 5.

Detalle:

- Cabecera con los campos del Holding y etiquetas de negocio.
- Gráfico `po-chart` tipo línea con `valuations` (`fecha` × `valor`). Sin puntos: texto “Todavía no hay valuación diaria. El job corre al cierre.”
- Botón Rescatar abre el modal con capital (solo lectura), total a acreditar (default = `mtm`), fecha (default hoy del cliente, el servidor puede pisarla si va vacía) e interés calculado en pantalla = `total − capital`. Al confirmar, POST rescue y volver a cartera.

Constituir: combo de instrumentos (`id — desc`), combo de bancos (`id — name`, agencia y cuenta se muestran y viajan en el body), ticker, capital, cantidad (default 1), TNA, moneda ARS/USD, inicio, vencimiento. Vencimiento puede ir vacío en FCI o acciones. No pedir naturaleza: sale de Z01.

Bancos: banco, nombre, agencia, cuenta.  
Movimientos: fecha, tipo ND/NC, valor, naturaleza, historial, banco.  
Instrumentos: código, descripción, renta (Fija / Variable / Mixta), usa API, naturaleza capital, naturaleza interés.

Locale de formato: `es-AR`. Fechas en pantalla `dd/mm/yyyy`. En el JSON, siempre ISO.

---

## 4. Cómo se embebe en el menú SIGAFIN

Hay **dos** HTTP en el AppServer. No mezclarlos.

| Servicio | Sección ini | Qué sirve |
|----------|-------------|-----------|
| Estáticos de la app | `[HTTP]` (puerto web, a menudo 80 u 8080) | `web/app-invest/` |
| REST | `[HTTPREST]` puerto **8404**, `URL=/rest` | `CLVINV01` |

El build de Angular:

```
ng build --configuration production --base-href /app-invest/
```

Copiar el contenido de `dist/.../browser` (o `dist/` según la versión de Angular) a la carpeta web del AppServer:

```
{RootPath}/web/app-invest/index.html
{RootPath}/web/app-invest/*.js
{RootPath}/web/app-invest/*.css
```

`environment` de producción: `apiBase` = URL absoluta del REST (`http://SERVIDOR:8404/rest` o la HTTPS de TOTVS Cloud). Same-origin `/rest` solo si en ese cliente el estático y el REST comparten host y puerto. Con el ini estándar **no** comparten puerto: el browser de la app en `:8080` llama al REST en `:8404`. Hace falta el `CORSEnable=1` y `AllowOrigin=*` que ya pide el boletín MVP.

### 4.1 Programa de menú

Quinto fuente, después de los cuatro PRW de inversiones. No lleva lógica de negocio.

```advpl
#Include "Protheus.ch"

/*/{Protheus.doc} CLVINVAPP
Abre la micro-app PO-UI de inversiones en el SmartClient.
La URL sale de MV_CLVAPP (default localhost web).
@author Claver / socio TOTVS
/*/
User Function CLVINVAPP()
    Local oWeb
    Local oWnd
    Local cUrl := AllTrim(GetMV("MV_CLVAPP", .F., "http://localhost:8080/app-invest/index.html"))

    DEFINE WINDOW oWnd TITLE "Inversiones" FROM 0,0 TO 600,1000 PIXEL
    oWeb := TWebEngine():New(oWnd, 0, 0, 1000, 600, cUrl)
    ACTIVATE WINDOW oWnd MAXIMIZED
Return NIL
```

SX6: `MV_CLVAPP`, carácter, la URL del `index.html` de **ese** servidor. No hardcodear el host en el RPO de cada cliente: el parámetro se cambia en VAL y en PRD.

Menú SIGAFIN (Configurador):

| Campo | Valor |
|-------|--------|
| Función | `U_CLVINVAPP` |
| Descripción | Inversiones |
| Módulo | SIGAFIN (06) |
| Tipo | Función de usuario |

El usuario de menú necesita permiso de la función y permiso de las tablas que el REST abre con su usuario de login (Z01, Z02, Z03, SA6, SE5, FINA100).

### 4.2 Login de la micro-app

`SECURITY=1` en HTTPREST: el SmartClient **no** le pasa la sesión AdvPL al browser. La primera pantalla es el login PO-UI.

```
POST {apiBase}/api/oauth2/v1/token
Content-Type: application/x-www-form-urlencoded

grant_type=password&username={usuarioProtheus}&password={clave}
```

Si ese path responde 404, probar `{apiBase}/api/oauth2/token` (el mismo fallback que usa Claver para subusuarios).

Guardar `access_token` en `sessionStorage` (no en `localStorage`). El interceptor lo manda como `Authorization: Bearer`. 401 limpia el token y vuelve a `/login`. La clave no se persiste.

El usuario del login es un usuario Protheus con acceso a SIGAFIN, no el usuario técnico `MV_CLVINVU` del job. El job y el REST de servicio pueden usar otro usuario; la persona que constituye y rescata entra con el suyo, porque FINA100 corre en el entorno de esa request.

### 4.3 Checklist de implantación PO-UI

```
Cliente / CUIT: _______________________
AppServer / entorno (VAL o PRD): ______
Puerto HTTP estático: _________________
URL MV_CLVAPP: ________________________
URL REST (apiBase): ___________________
Z01/Z02/Z03 + 4 PRW ya del boletín MVP: [ ]
CLVINVAPP.PRW compilado: [ ]
dist copiado a web/app-invest: [ ]
MV_CLVAPP apunta al index.html: [ ]
Menú SIGAFIN U_CLVINVAPP: [ ]
GET health 200 con Bearer: [ ]
Login PO-UI con usuario tesorero: [ ]
Alta de prueba → Z02 + ND SE5: [ ]
Rescate de prueba → status 2 + NC capital: [ ]
JOBFINZ03 programado y Z03 visible en el gráfico: [ ]
GMUD VAL → PRD (RPO + carpeta web + SX6): [ ]
```

En PRD se versiona junto el RPO y la carpeta `web/app-invest`. Un RPO nuevo sin el `dist` abre una ventana en blanco. Un `dist` nuevo contra un RPO viejo puede pedir campos que el REST no tiene: desplegar los dos.

---

## 5. Errores que la app muestra en castellano

| HTTP | Texto |
|------|--------|
| 0 / red | No llegamos al AppServer. Revisá la URL del REST y el CORS. |
| 401 | Sesión vencida. Volvé a ingresar. |
| 403 | Este usuario no tiene permiso en Protheus para la acción. |
| 404 en un holding | No encontramos esa inversión en la filial. |
| 400 | Mostrar `message` del body. Si no viene, “Protheus rechazó los datos.” |
| 5xx | Error del servidor Protheus. Reintentá. Si insiste, mirá el console.log del AppServer (FINA100). |

---

## 6. Fuera de este implante

- Reemplazar SIGAFIN, FINA100 o el MVC `FINZINV` / `FINZRES`.
- Pasar la UI por `claver.com.ar` o por el proxy `/api/protheus-invest/proxy`.
- Cotización PPI, saldo SA6 en vivo, rescate parcial, anulación, asiento CT2, eCheq.
- TLPP. El REST que esta app consume es el `CLVINV01.PRW` actual. Un port a TLPP es otro boletín y no cambia el JSON de esta versión mientras se respete el contrato de la sección 2.
