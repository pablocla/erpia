import type { Metadata } from "next"
import { resolverEmpresaPublica } from "@/lib/hospitalidad/comanda-mesa-service"

/** Title/OG de la carta del local (no los del Holding). */
export async function generateMetadata({ params }: { params: Promise<{ empresaId: string }> }): Promise<Metadata> {
  const { empresaId } = await params
  const empresa = await resolverEmpresaPublica(empresaId).catch(() => null)
  const nombre = empresa?.nombre ?? "Carta digital"
  const title = `${nombre} — Carta`
  const description = `Carta digital de ${nombre}. Pedí desde tu mesa.`
  return {
    title,
    description,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  }
}

export default function MenuLayout({ children }: { children: React.ReactNode }) {
  return children
}
