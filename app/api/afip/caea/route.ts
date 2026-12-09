/**
 * GET  /api/afip/caea          — Consultar CAEA vigente en DB (sin llamar a AFIP)
 * POST /api/afip/caea          — Solicitar nuevo CAEA a AFIP y persistir en DB
 * PUT  /api/afip/caea          — Informar comprobantes emitidos offline con CAEA
 *
 * Flujo CAEA (RG 5782/2025 — contingencia offline):
 *  1. Al inicio de cada quincena: POST para solicitar CAEA → se guarda en Factura.caea
 *  2. Si AFIP cae: el POS usa el CAEA del campo Empresa.caeaVigente para emitir offline
 *  3. Al recuperar conectividad: PUT informarComprobantes para registrar en AFIP
 */
import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { prisma } from "@/lib/prisma"
import { AFIPSoapClient } from "@/lib/afip/soap-client"
import { CAEAService } from "@/lib/afip/caea-service"
import { informarComprobantesCaeaPendientes } from "@/lib/afip/caea-informar"
import { z } from "zod"

// ─── GET — consultar CAEA vigente almacenado en DB ───────────────────────────

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const empresa = await prisma.empresa.findUnique({
      where: { id: ctx.auth.empresaId },
      select: {
        cuit: true,
        caeaVigente: true,
        caeaVigDesde: true,
        caeaVigHasta: true,
        caeaTopeInformar: true,
        caeaQuincena: true,
        caeaPeriodo: true,
      },
    })

    if (!empresa) return NextResponse.json({ error: "Empresa no encontrada" }, { status: 404 })

    const ahora = new Date()
    const vigente = empresa.caeaVigente && empresa.caeaVigHasta
      ? ahora <= new Date(empresa.caeaVigHasta)
      : false

    return NextResponse.json({
      caeaVigente: empresa.caeaVigente,
      vigente,
      periodo: empresa.caeaPeriodo,
      quincena: empresa.caeaQuincena,
      vigDesde: empresa.caeaVigDesde,
      vigHasta: empresa.caeaVigHasta,
      topeInformar: empresa.caeaTopeInformar,
      diasParaVencer: empresa.caeaVigHasta
        ? Math.ceil((new Date(empresa.caeaVigHasta).getTime() - ahora.getTime()) / 86400000)
        : null,
    })
  } catch (error) {
    console.error("Error al consultar CAEA:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

// ─── POST — solicitar nuevo CAEA a AFIP ──────────────────────────────────────

const solicitarSchema = z.object({
  puntoVenta: z.number().int().min(1).max(9999),
})

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const body = await request.json()
    const parsed = solicitarSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos", detalles: parsed.error.flatten() }, { status: 400 })
    }

    const empresa = await prisma.empresa.findUnique({
      where: { id: ctx.auth.empresaId },
      select: {
        cuit: true,
        certificadoCRT: true,
        certificadoKEY: true,
        entornoAfip: true,
        caeaVigente: true,
        caeaPeriodo: true,
        caeaQuincena: true,
        caeaVigDesde: true,
        caeaVigHasta: true,
        caeaTopeInformar: true,
      },
    })

    if (!empresa) return NextResponse.json({ error: "Empresa no encontrada" }, { status: 404 })
    if (!empresa.certificadoCRT || !empresa.certificadoKEY) {
      return NextResponse.json({ error: "Certificados AFIP no configurados. Configure los certificados antes de solicitar CAEA." }, { status: 400 })
    }

    // Si ya hay un CAEA otorgado para la quincena en curso, devolverlo sin pedir otro ni pisarlo
    const ahora = new Date()
    const periodoActual = `${ahora.getFullYear()}${String(ahora.getMonth() + 1).padStart(2, "0")}`
    const quincenaActual = ahora.getDate() <= 15 ? 1 : 2
    if (
      empresa.caeaVigente &&
      empresa.caeaPeriodo === periodoActual &&
      empresa.caeaQuincena === quincenaActual &&
      empresa.caeaVigHasta &&
      ahora <= new Date(empresa.caeaVigHasta)
    ) {
      const ymd = (d: Date | null) =>
        d ? `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}` : ""
      return NextResponse.json({
        ok: true,
        yaOtorgado: true,
        caea: empresa.caeaVigente,
        periodo: empresa.caeaPeriodo,
        quincena: empresa.caeaQuincena,
        vigDesde: ymd(empresa.caeaVigDesde),
        vigHasta: ymd(empresa.caeaVigHasta),
        topeInformar: ymd(empresa.caeaTopeInformar),
        mensaje: "Ya existe un CAEA otorgado para esta quincena; se devuelve el existente.",
      })
    }

    const entorno = (empresa.entornoAfip as "homologacion" | "produccion") ?? "homologacion"
    const soapClient = new AFIPSoapClient(entorno)
    const caeaService = new CAEAService(entorno)

    // Autenticar con AFIP
    const auth = await soapClient.authenticate(
      empresa.cuit,
      empresa.certificadoCRT,
      empresa.certificadoKEY,
      "wsfe",
    )

    // Solicitar CAEA
    const caeaData = await caeaService.solicitarCAEA(auth, empresa.cuit, parsed.data.puntoVenta)

    // Persistir en Empresa
    await prisma.empresa.update({
      where: { id: ctx.auth.empresaId },
      data: {
        caeaVigente: caeaData.caea,
        caeaPeriodo: caeaData.periodo,
        caeaQuincena: caeaData.quincena,
        caeaVigDesde: new Date(
          parseInt(caeaData.fechaDesde.slice(0, 4)),
          parseInt(caeaData.fechaDesde.slice(4, 6)) - 1,
          parseInt(caeaData.fechaDesde.slice(6, 8)),
        ),
        caeaVigHasta: new Date(
          parseInt(caeaData.fechaHasta.slice(0, 4)),
          parseInt(caeaData.fechaHasta.slice(4, 6)) - 1,
          parseInt(caeaData.fechaHasta.slice(6, 8)),
        ),
        caeaTopeInformar: new Date(
          parseInt(caeaData.fechaTopeInformar.slice(0, 4)),
          parseInt(caeaData.fechaTopeInformar.slice(4, 6)) - 1,
          parseInt(caeaData.fechaTopeInformar.slice(6, 8)),
        ),
      },
    })

    return NextResponse.json({
      ok: true,
      caea: caeaData.caea,
      periodo: caeaData.periodo,
      quincena: caeaData.quincena,
      vigDesde: caeaData.fechaDesde,
      vigHasta: caeaData.fechaHasta,
      topeInformar: caeaData.fechaTopeInformar,
      mensaje: `CAEA otorgado. Válido del ${caeaData.fechaDesde} al ${caeaData.fechaHasta}.`,
    })
  } catch (error: any) {
    console.error("Error al solicitar CAEA:", error)
    return NextResponse.json({ error: error?.message ?? "Error al solicitar CAEA a AFIP" }, { status: 500 })
  }
}

// ─── PUT — informar comprobantes offline emitidos con CAEA ───────────────────

const informarSchema = z.object({
  puntoVenta: z.number().int().min(1).max(9999).optional(),
  caea: z.string().min(10).optional(),
})

export async function PUT(request: NextRequest) {
  try {
    const ctx = await getAuthContext(request)
    if (!ctx.ok) return ctx.response

    const body = await request.json()
    const parsed = informarSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos", detalles: parsed.error.flatten() }, { status: 400 })
    }

    const resultado = await informarComprobantesCaeaPendientes(
      ctx.auth.empresaId,
      parsed.data.puntoVenta,
    )

    if (resultado.informados === 0 && resultado.errores.length === 0) {
      return NextResponse.json({
        ok: true,
        mensaje: "No hay comprobantes CAEA pendientes de informar",
        informados: 0,
      })
    }

    return NextResponse.json({
      ok: resultado.ok,
      informados: resultado.informados,
      errores: resultado.errores,
      mensaje: resultado.ok
        ? `${resultado.informados} comprobante(s) informados correctamente a AFIP.`
        : `${resultado.informados} informados, ${resultado.errores.length} con error.`,
    })
  } catch (error: any) {
    console.error("Error al informar CAEA:", error)
    return NextResponse.json({ error: error?.message ?? "Error al informar comprobantes CAEA" }, { status: 500 })
  }
}
