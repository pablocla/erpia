/**
 * Vitest global setup
 * - Mocks Prisma client for unit tests (no DB required)
 * - Sets up common test utilities
 */

import { vi } from "vitest"

// â”€â”€â”€ PRISMA MOCK â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// All tests run against a mock prisma client. For integration tests that need
// a real database, skip the mock and use a test database URL.

const mockPrismaClient: Record<string, any> = {}

const prismaModels = [
  "empresa", "cliente", "proveedor", "factura", "lineaFactura", "compra",
  "lineaCompra", "asientoContable", "movimientoContable", "categoria",
  "producto", "movimientoStock", "caja", "movimientoCaja", "notaCredito",
  "remito", "lineaRemito", "configuracionImpresora", "usuario",
  "configuracionFuncional", "handlerLog", "cuentaCobrar", "cuentaPagar",
  "recibo", "ordenPago", "stockDeposito", "profesional", "turno",
  "paciente", "consulta", "planMembresia", "membresia", "salon", "mesa",
  "comanda", "lineaComanda", "movimientoBancario", "logActividad",
  "cuentaContable", "configAsientoCuenta", "numerador", "parametroFiscal",
  // Sprint 11+ models
  "periodoFiscal", "configuracionModulo", "periodoIIBB",
  "presupuesto", "lineaPresupuesto", "activoFijo", "cotizacion", "centroCosto",
  "pedidoVenta", "lineaPedidoVenta", "ordenCompra", "lineaOrdenCompra",
  "recepcionCompra", "lineaRecepcionCompra", "listaPicking", "lineaPicking",
  "envio", "transportista", "deposito", "dispositivoIoT", "lecturaIoT", "alertaIoT",
  "listaMateriales", "componenteBOM", "ordenProduccion",
  "padronRegimenCliente", "retencionSICORE", "ticket", "comentarioTicket",
  "cheque", "cuentaBancaria", "puntoVentaConfig", "serie",
  "condicionPago", "formaPago", "listaPrecio", "itemListaPrecio",
  "vendedor", "moneda", "banco", "provincia", "localidad", "pais",
  "tipoCliente", "estadoCliente", "rubro", "canalVenta", "segmentoCliente",
  "zonaGeografica", "taxConcepto", "taxTasa", "cOT", "feriado",
  "itemRecibo", "itemOrdenPago", "transferenciaDeposito", "lineaTransferencia",
  "lote", "motivo", "inscripcionIIBB", "configFiscalEmpresa",
  // Sprint maestros contables/financieros models
  "rubroContable", "tipoAsiento", "plantillaAsiento", "lineaPlantillaAsiento",
  "tipoComprobanteMaestro", "tipoRetencion", "regimenRetencion",
  "tipoMovimientoBancario", "conceptoCobroPago", "planCuotas",
  "entidadFinanciera", "sucursal", "cobrador", "tipoOperacionComercial",
  "cajaTipo", "campoPersonalizado", "valorCampoPersonalizado",
  "tablaAuxiliar", "valorAuxiliar", "configuracionCampo",
  // Sprint impuestos â€” tax engineering models
  "tributoFactura", "tributoCompra", "regimenPercepcion",
  "padronRegimenProveedor", "retencionRecibo", "declaracionJurada",
  "clasificacionFiscal", "actividadEconomica", "configFiscalEmpresa",
  // Sprint mejoras â€” schema enrichment models
  "marca", "notaDebito", "lineaNotaCredito", "lineaNotaDebito", "feriado",
  "listaPrecio", "itemListaPrecio",
  // Sprint agentes IA
  "agenteLog",
  // Sprint competitive gap â€” SAP/Tango/Colppy parity
  "cadenaAprobacion", "nivelAprobacion", "solicitudAprobacion", "pasoAprobacion",
  "presupuestoGasto", "lineaPresupuestoGasto", "proyeccionFlujoCaja",
  "lead", "oportunidad", "actividadCRM",
  "correridaMRP", "sugerenciaMRP",
  "plantillaInspeccion", "criterioInspeccion", "inspeccionCalidad", "resultadoInspeccion",
  "kPIDefinicion", "kPISnapshot",
  "gastoRecurrente", "ajusteInflacion", "coeficienteInflacion",
  // Sprint competitive gap #2 â€” MercadoPago, CITI, RRHH, Mantenimiento, Alertas, etc.
  "documentoAdjunto", "facturaRecurrente", "mercadoPagoConfig", "mercadoPagoTransaccion", "tiendaConfig",
  "reglaAlerta", "configuracionIANotificacion", "empleado", "generacionCITI", "cotizacionAutomatica",
  "planMantenimiento", "ordenTrabajo",
  // Agro
  "agroGrano", "agroSilo", "agroPrecioPizarra", "agroTicketBalanza", "agroContrato", "agroLiquidacion", "agroLote",
  "agroCannabisPerfil", "agroCannabisGenetica", "agroCannabisSala", "agroCannabisCiclo",
  "agroCannabisInsumo", "agroCannabisAplicacion", "agroCannabisAnalisisSuelo", "agroCannabisCosecha",
  // Caja arqueo
  "arqueoCaja",
  // WhatsApp
  "mensajePendienteWhatsApp",
  // Pendientes manuales
  "tareaPendiente",
  // Aprobaciones pendientes
  "solicitudAprobacion",
  // Jornadas fiscales
  "jornadaFiscal",
  // Automation Hub
  "automationConfig",
  "automationEventMap",
  "automationPlaybook",
  "automationVirtualWorker",
  "automationExecution",
  "automationPollQueue",
  "productoComercial",
  "suscripcionModulo",
  "featureEmpresa",
  "usageEvent",
  "conexionIntegracion",
  "integracionSyncLog",
  // Ops console
  "tenantEntorno",
  "analistaAsignacion",
  "opsJob",
  "opsPipeline",
  "sistemaLog",
  "proyectoImplementacion",
  "actaImplementacion",
  "reporteDefinicion",
  "reporteCatalogoCampo",
  "analyticsSmartView",
  "analyticsDashboard",
  // Marketplace
  "marketplaceOrden",
  "marketplaceProvisionJob",
  "marketplaceTareaAnalista",
  "fiadoNotificacionLog",
  // Claver Nicho
  "nicheMovimiento",
  "consorcio",
  "unidadFuncional",
  "consorcioGasto",
  "consorcioExpensa",
  "consorcioMensaje",
  "propiedad",
  "contratoAlquiler",
  "ordenProvision",
  "oficioTrabajo",
  "academyCurso",
  "academyModulo",
  "academyLeccion",
  "academyMatricula",
  "academyProgreso",
]

for (const model of prismaModels) {
  mockPrismaClient[model] = {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    upsert: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
    count: vi.fn(),
    aggregate: vi.fn(),
    groupBy: vi.fn(),
    fields: {},
  }
}

mockPrismaClient.$transaction = vi.fn(async (fn: any) => {
  if (typeof fn === "function") {
    return fn(mockPrismaClient)
  }
  return Promise.all(fn)
})

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrismaClient,
  default: mockPrismaClient,
}))

export { mockPrismaClient }
