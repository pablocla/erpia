/**
 * Seed idempotente del tenant DEMO bar/cervecería (sin AFIP, sin usuarios).
 *
 *   npx tsx scripts/seed-bar-demo.ts          # crea/actualiza
 *   npx tsx scripts/seed-bar-demo.ts --reset  # además: comandas abiertas → canceladas, mesas libres
 *
 * Usa DATABASE_URL del entorno. Acceso: Claver Cloud → "Cervecería Lúpulo Norte (DEMO)" → "Ingresar ERP".
 * Carta pública estable: /menu/bar-demo?mesa=4 (alias por CUIT DEMO-BAR-0001).
 */
import { resetBarDemo, seedBarDemo } from "@/lib/provisioning/seed-bar-demo"
import { prisma } from "@/lib/prisma"

async function main() {
  const r = await seedBarDemo()
  console.log(`Bar demo empresaId=${r.empresaId} (${r.empresaCreada ? "creada" : "ya existía"})`)
  console.log(`Carta: ${r.categorias} categorías · ${r.platos} platos · ${r.insumos} insumos · ${r.recetas} recetas`)
  console.log(`Salones: ${r.salones.map((s) => `${s.nombre}#${s.id} (${s.mesas} mesas)`).join(", ")}`)
  console.log("AFIP: OFF (ticket_solo + facturacion_afip=false) · Plan Pro · core.claver")
  console.log(`Carta QR: /menu/bar-demo?mesa=4  (o /menu/${r.empresaId}?mesa=4)`)
  if (process.argv.includes("--reset")) {
    const x = await resetBarDemo()
    console.log(`Reset: ${x.comandasCanceladas} comandas canceladas · ${x.mesasLiberadas} mesas libres`)
  }
}

main()
  .catch((err) => {
    console.error("seed-bar-demo falló:", err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
