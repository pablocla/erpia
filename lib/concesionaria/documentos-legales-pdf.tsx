/**
 * G-01 — Render a PDF (@react-pdf/renderer, patrón de app/api/fumigacion/certificado/[otId]/route.tsx)
 * de los documentos legales de concesionaria a partir de un DocumentoModel.
 */
import React from "react"
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer"
import type { DocumentoModel } from "./documentos-legales"

const styles = StyleSheet.create({
  page: { padding: 36, fontFamily: "Helvetica", fontSize: 9.5, color: "#222" },
  header: { borderBottom: "1px solid #999", paddingBottom: 8, marginBottom: 10 },
  agencia: { fontSize: 11, fontWeight: "bold" },
  muted: { color: "#666", fontSize: 8.5 },
  title: { fontSize: 15, fontWeight: "bold", marginTop: 8 },
  sectionTitle: { fontSize: 10.5, fontWeight: "bold", marginTop: 10, marginBottom: 4, backgroundColor: "#eee", padding: 3 },
  row: { flexDirection: "row", marginBottom: 2 },
  label: { width: 150, color: "#555" },
  value: { flex: 1 },
  legajoRow: { flexDirection: "row", marginBottom: 1.5 },
  legajoMark: { width: 40, fontWeight: "bold" },
  alertBox: { marginTop: 10, padding: 6, border: "1px solid #c33", backgroundColor: "#fdeeee" },
  alertTitle: { color: "#a22", fontWeight: "bold", marginBottom: 2 },
  alertLine: { color: "#a22", marginBottom: 1 },
  firmas: { flexDirection: "row", justifyContent: "space-between", marginTop: 56 },
  firma: { width: "42%", borderTop: "1px solid #333", paddingTop: 4, textAlign: "center", fontSize: 8.5 },
  nota: { marginTop: 18, color: "#777", fontSize: 7.5 },
})

export function DocumentoLegalPdf({ model }: { model: DocumentoModel }) {
  const { agencia } = model
  const fecha = new Date(model.emitidoEn).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })
  return (
    <Document title={model.titulo} author={agencia.razonSocial}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.agencia}>{agencia.razonSocial}</Text>
          <Text style={styles.muted}>CUIT {agencia.cuit}</Text>
          <Text style={styles.title}>{model.titulo}</Text>
          <Text style={styles.muted}>Emitido el {fecha}</Text>
        </View>

        {model.secciones.map((s) => (
          <View key={s.titulo} wrap={false}>
            <Text style={styles.sectionTitle}>{s.titulo}</Text>
            {s.lineas.map((l) => (
              <View key={`${s.titulo}-${l.label}`} style={styles.row}>
                <Text style={styles.label}>{l.label}</Text>
                <Text style={styles.value}>{l.value}</Text>
              </View>
            ))}
          </View>
        ))}

        <View wrap={false}>
          <Text style={styles.sectionTitle}>Documentación de la unidad (legajo)</Text>
          {model.legajo.items.map((i) => (
            <View key={i.label} style={styles.legajoRow}>
              <Text style={styles.legajoMark}>{i.ok ? "[ SI ]" : "[ NO ]"}</Text>
              <Text>{i.label}{i.ok ? "" : " — FALTA"}</Text>
            </View>
          ))}
        </View>

        {model.alertas.length > 0 ? (
          <View style={styles.alertBox} wrap={false}>
            <Text style={styles.alertTitle}>PENDIENTES ANTES DE FIRMAR</Text>
            {model.alertas.map((a) => (
              <Text key={a} style={styles.alertLine}>• {a}</Text>
            ))}
          </View>
        ) : null}

        <View style={styles.firmas} wrap={false}>
          {model.firmas.map((f) => (
            <Text key={f} style={styles.firma}>{f}</Text>
          ))}
        </View>

        <Text style={styles.nota}>{model.nota}</Text>
      </Page>
    </Document>
  )
}

export async function renderDocumentoLegalPdf(model: DocumentoModel): Promise<Buffer> {
  return renderToBuffer(<DocumentoLegalPdf model={model} />)
}
