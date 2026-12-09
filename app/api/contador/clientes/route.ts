import { type NextRequest, NextResponse } from "next/server"
import { getAuthContext } from "@/lib/auth/empresa-guard"
import { normalizarRolSistema } from "@/lib/auth/permisos-guard"
import {
  autorizarEstudioDesdeCliente,
  desvincularCliente,
  invitarClienteAEstudio,
  listClientesDelEstudio,
  listInvitacionesPendientesParaCliente,
  normalizarPermisoContador,
  rechazarInvitacionEstudio,
  resumenComisionesEstudio,
} from "@/lib/contador/multi-empresa-service"

/** Otorgar o revocar acceso fiscal de terceros es decisión del dueño (alias admin/administrador/propietario → dueno). */
function denegarSinRol(lado: "cliente" | "estudio") {
  return NextResponse.json(
    {
      error:
        lado === "cliente"
          ? "Solo el dueño de la empresa puede autorizar o revocar el acceso de un estudio contable."
          : "Solo el dueño o el contador del estudio pueden invitar o desvincular clientes.",
      codigo: "PERMISO_DENEGADO",
    },
    { status: 403 },
  )
}

/** GET — lista de empresas cliente del estudio + solicitudes pendientes + comisiones partner */
export async function GET(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const [clientes, invitacionesPendientes, comisiones] = await Promise.all([
      listClientesDelEstudio(auth.auth.empresaId),
      listInvitacionesPendientesParaCliente(auth.auth.empresaId),
      resumenComisionesEstudio(auth.auth.userId),
    ])
    return NextResponse.json({
      clientes,
      estudioEmpresaId: auth.auth.empresaId,
      invitacionLink: `/dashboard/contador?autorizar=${auth.auth.empresaId}`,
      invitacionesPendientes,
      comisiones,
    })
  } catch (err) {
    console.error("[contador/clientes GET]", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error" },
      { status: 500 },
    )
  }
}

/**
 * POST
 * - action: "invitar" | "vincular" { clienteEmpresaId } — envía invitación INACTIVA (requiere aceptación del cliente)
 * - action: "autorizar_estudio" { estudioCuitOrId } — comercio autoriza acceso de lectura al estudio
 * - action: "rechazar_invitacion" { estudioEmpresaId } — comercio rechaza invitación pendiente
 * - action: "desvincular" { clienteEmpresaId? , estudioEmpresaId? }
 */
export async function POST(request: NextRequest) {
  const auth = await getAuthContext(request)
  if (!auth.ok) return auth.response

  try {
    const body = await request.json()
    const action = body.action as string
    const rol = normalizarRolSistema(auth.auth.rol)
    const esDueno = rol === "dueno"
    const puedeComoEstudio = rol === "dueno" || rol === "contador"

    if (action === "invitar" || action === "vincular") {
      if (!puedeComoEstudio) return denegarSinRol("estudio")
      const clienteEmpresaId = Number(body.clienteEmpresaId)
      if (!clienteEmpresaId) {
        return NextResponse.json({ error: "clienteEmpresaId requerido" }, { status: 400 })
      }
      const link = await invitarClienteAEstudio({
        estudioEmpresaId: auth.auth.empresaId,
        clienteEmpresaId,
        creadoPorUserId: auth.auth.userId,
        permisos: normalizarPermisoContador(body.permisos),
        notas: body.notas,
      })
      return NextResponse.json({
        ok: true,
        pendienteAutorizacion: !link.activo,
        link,
        invitacionLink: `/dashboard/contador?autorizar=${auth.auth.empresaId}`,
      })
    }

    if (action === "autorizar_estudio") {
      if (!esDueno) return denegarSinRol("cliente")
      const estudioCuitOrId = String(body.estudioCuitOrId ?? "").trim()
      if (!estudioCuitOrId) {
        return NextResponse.json({ error: "estudioCuitOrId requerido" }, { status: 400 })
      }
      const link = await autorizarEstudioDesdeCliente({
        clienteEmpresaId: auth.auth.empresaId,
        estudioCuitOrId,
        creadoPorUserId: auth.auth.userId,
      })
      return NextResponse.json({ ok: true, link })
    }

    if (action === "rechazar_invitacion") {
      if (!esDueno) return denegarSinRol("cliente")
      const estudioEmpresaId = Number(body.estudioEmpresaId)
      if (!estudioEmpresaId) {
        return NextResponse.json({ error: "estudioEmpresaId requerido" }, { status: 400 })
      }
      await rechazarInvitacionEstudio(auth.auth.empresaId, estudioEmpresaId)
      return NextResponse.json({ ok: true })
    }

    if (action === "desvincular") {
      const clienteEmpresaId = Number(body.clienteEmpresaId)
      const estudioEmpresaId = Number(body.estudioEmpresaId)
      if (clienteEmpresaId) {
        if (!puedeComoEstudio) return denegarSinRol("estudio")
        await desvincularCliente(auth.auth.empresaId, clienteEmpresaId)
        return NextResponse.json({ ok: true })
      }
      if (estudioEmpresaId) {
        if (!esDueno) return denegarSinRol("cliente")
        await desvincularCliente(estudioEmpresaId, auth.auth.empresaId)
        return NextResponse.json({ ok: true })
      }
      return NextResponse.json(
        { error: "clienteEmpresaId o estudioEmpresaId requerido" },
        { status: 400 },
      )
    }

    return NextResponse.json({ error: "action inválida" }, { status: 400 })
  } catch (err) {
    console.error("[contador/clientes POST]", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error" },
      { status: 500 },
    )
  }
}

