/**
 * G-02 — PDF del comprobante de suscripción (patrón @react-pdf de
 * app/api/fumigacion/certificado/[otId]/route.tsx).
 * Si todavía no tiene CAE se marca como "pendiente de emisión" (no válido como factura).
 */
import React from "react"
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer"
import { prisma } from "@/lib/prisma"
import {
  CONDICION_IVA_SUSCRIPTOR_LABEL,
} from "@/lib/billing/datos-fiscales-suscriptor"
import type {
  ComprobanteSuscripcionDTO,
  ComprobanteSuscripcionMeta,
} from "@/lib/billing/comprobantes-suscripcion"

const styles = StyleSheet.create({
  page: { padding: 40, fontFamily: "Helvetica", fontSize: 10, color: "#222" },
  header: { flexDirection: "row", justifyContent: "space-between", borderBottom: "1px solid #ccc", paddingBottom: 10, marginBottom: 14 },
  letra: { fontSize: 28, fontWeight: "bold", border: "1px solid #222", paddingHorizontal: 10, paddingVertical: 2 },
  title: { fontSize: 16, fontWeight: "bold" },
  muted: { color: "#666" },
  section: { marginBottom: 12 },
  row: { flexDirection: "row", marginBottom: 3 },
  label: { width: 140, color: "#555" },
  value: { flex: 1 },
  totals: { marginTop: 10, borderTop: "1px solid #ccc", paddingTop: 8, alignItems: "flex-end" },
  total: { fontSize: 13, fontWeight: "bold", marginTop: 4 },
  warn: { marginTop: 14, padding: 8, border: "1px solid #c77", color: "#933" },
  qr: { width: 90, height: 90, marginTop: 10 },
})

const ars = (n: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(n)

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  )
}

export async function renderComprobanteSuscripcionPdf(
  dto: ComprobanteSuscripcionDTO,
  meta: ComprobanteSuscripcionMeta,
): Promise<Buffer> {
  let qr: string | null = null
  if (meta.estado === "emitida" && meta.facturaId && meta.emisor?.empresaId) {
    const f = await prisma.factura.findFirst({
      where: { id: meta.facturaId, empresaId: meta.emisor.empresaId },
      select: { qrBase64: true },
    })
    qr = f?.qrBase64 ?? null
  }
  const emitida = meta.estado === "emitida"

  const doc = (
    <Document title={`Comprobante suscripción ${meta.periodo}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>{meta.emisor?.razonSocial ?? "Claver"}</Text>
            {meta.emisor?.cuit ? <Text style={styles.muted}>CUIT {meta.emisor.cuit}</Text> : null}
            <Text style={styles.muted}>Responsable Inscripto</Text>
          </View>
          <Text style={styles.letra}>{meta.tipo}</Text>
          <View>
            <Text style={styles.title}>{emitida ? `Factura ${meta.tipo}` : "Comprobante pendiente"}</Text>
            <Text>N° {dto.numero ?? "a asignar"}</Text>
            <Text style={styles.muted}>Período {meta.periodo}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Row label="Razón social" value={meta.receptor.razonSocial || "-"} />
          <Row label="CUIT" value={meta.receptor.cuit ?? "-"} />
          <Row
            label="Condición frente al IVA"
            value={CONDICION_IVA_SUSCRIPTOR_LABEL[meta.receptor.condicionIva]}
          />
        </View>

        <View style={styles.section}>
          <Row label="Concepto" value={`Suscripción Claver ${meta.periodo}`} />
          <Row label="Módulos" value={meta.skus.join(", ") || "-"} />
        </View>

        <View style={styles.totals}>
          {meta.tipo === "A" ? (
            <>
              <Text>Neto gravado: {ars(meta.neto)}</Text>
              <Text>IVA 21%: {ars(meta.iva)}</Text>
            </>
          ) : (
            <Text>IVA contenido (Ley 27.743): {ars(meta.iva)}</Text>
          )}
          <Text style={styles.total}>Total: {ars(meta.total)}</Text>
        </View>

        {emitida ? (
          <View style={styles.section}>
            <Row label="CAE" value={meta.cae ?? "-"} />
            <Row
              label="Vto. CAE"
              value={meta.vencimientoCAE ? new Date(meta.vencimientoCAE).toLocaleDateString("es-AR") : "-"}
            />
            {qr ? <Image style={styles.qr} src={qr} /> : null}
          </View>
        ) : (
          <Text style={styles.warn}>
            Pendiente de emisión en ARCA. Este documento no es válido como factura; vas a poder
            descargar la factura con CAE apenas se emita.
          </Text>
        )}
      </Page>
    </Document>
  )

  return renderToBuffer(doc)
}
