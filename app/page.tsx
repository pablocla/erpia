import type { Metadata } from "next"
import { ClaverDirectHome } from "@/components/marketing/claver-direct-home"
import { OFERTA_POS_ANCLA, SETUP_FEE_ARS } from "@/lib/comercial/ofertas-comerciales"
import { getSiteUrl } from "@/lib/marketing/landing-seo"

const siteUrl = getSiteUrl()

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Claver — Software de gestión, POS y Factura ARCA para Argentina",
  description:
    "Elegí tu rubro, probá la demo en vivo o activá tu plan desde $12.900/mes + IVA. POS, stock, concesionarias, servicios, gimnasios y factura electrónica ARCA.",
  alternates: { canonical: "/" },
}

/**
 * Home comercial direccional (claver.com.ar): rubro, demo viva, precio en ARS + IVA y alta/compra directa.
 * Portal institucional de holding movido a /holding.
 */
export default function HomePage() {
  return (
    <ClaverDirectHome
      posMonthly={OFERTA_POS_ANCLA.precioPackArs ?? 12_900}
      setupFeeArs={SETUP_FEE_ARS}
    />
  )
}
