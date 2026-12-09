# G-02 (CLV-11) · Factura A/B automática al suscriptor

## Flujo
1. `/dashboard/mi-plan` → "Datos de facturación" (CUIT, razón social, condición frente al IVA).
   `PUT /api/billing/datos-fiscales` o `datosFiscales` en el body de
   `POST /api/billing/create-subscription` / `POST /api/billing/subscribe`.
2. Checkout (`lib/billing/billing-checkout-service.ts`): sin datos confirmados → **400**
   `{ code: "DATOS_FISCALES_REQUERIDOS", campos }` y **no** se llama a Mercado Pago.
   El CUIT se valida con `validarCuitAfip` (módulo 11). CUIT opcional solo para Consumidor Final.
3. Webhook MP `authorized` → `activarSuscripcionPagada` → `onSuscripcionPagada`
   → `registrarComprobanteSuscripcion` (`lib/billing/comprobantes-suscripcion.ts`):
   - RI → Factura A (tipoCbte 1). Monotributo / Exento / CF → Factura B (tipoCbte 6).
   - Neto = `transaction_amount / 1.21` del preapproval si MP lo informa (cubre anual);
     si no, el monto que ya usaba el flujo de comisiones. IVA 21%.
   - Emite creando la `Factura` en el tenant de Claver (cliente = suscriptor) y pidiendo CAE
     con `solicitarCaeFactura` (servicio AFIP existente, sin cambios).
4. "Mis comprobantes de suscripción" en `/dashboard/mi-plan`:
   `GET /api/billing/comprobantes` y `GET /api/billing/comprobantes/[id]/pdf`
   (getAuthContext + whereEmpresa; 404 si el comprobante es de otra empresa).

## Persistencia (sin cambios de schema)
| Qué | Dónde |
|---|---|
| Datos fiscales del suscriptor | `ParametroFiscal` del suscriptor, clave `suscripcion_datos_fiscales`, JSON en `descripcion` |
| Comprobante | `ParametroFiscal` del suscriptor, clave `suscripcion_cbte:<YYYY-MM>`, categoría `suscripcion_cbte`, `valor` = total, JSON en `descripcion` |
| Factura fiscal | `Factura` + `LineaFactura` en el tenant emisor de Claver (`observaciones` = `SUSCRIPCION_CLAVER empresa=<id> periodo=<YYYY-MM>`) |

`Empresa.cuit` / `Empresa.condicionIva` del suscriptor **no** se tocan (gobiernan su propia facturación POS/AFIP).

## Idempotencia
- MP: dedupe existente (`mp_wh_ultimo_evento` + estado `authorized`).
- Comprobante: `@@unique([empresaId, clave, pais])` con clave por período → un webhook repetido o
  concurrente no crea un segundo comprobante (P2002 → se devuelve el existente).
- Reintento: si quedó pendiente, se reusa la misma `Factura` (por `facturaId` o el marcador en
  `observaciones`), nunca se crea otra.

## Encolado
Queda `estado: "pendiente"` con `motivoPendiente`:
`emisor_no_configurado` · `emisor_sin_certificado` · `afip_error` (+ `ultimoError`) · `datos_fiscales_faltantes`.
El webhook responde 200 igual. Reintento: `reintentarComprobanteSuscripcion(empresaId, id)` o un
nuevo `authorized` del mismo período. No hay cron nuevo (`vercel.json` queda `{}`).

## Env vars
| Variable | Obligatoria | Uso |
|---|---|---|
| `CLAVER_EMISOR_CUIT` | sí, para emitir | CUIT de la `Empresa` (tenant) de Claver con certificados AFIP cargados. Sin ella todo queda encolado. |
| `CLAVER_EMISOR_PUNTO_VENTA` | no | Punto de venta WSFE. Default: `Empresa.puntoVenta` del emisor. |

El entorno AFIP (homologación/producción) sale de `Empresa.entorno` del emisor, como en el resto de `lib/afip`.
