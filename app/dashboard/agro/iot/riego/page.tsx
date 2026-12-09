import { ProximamenteCard } from "@/components/agro/proximamente-card"

export default function AgroIoTRiegoPage() {
  return (
    <div className="space-y-4 p-4">
      <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Riego inteligente</h1>
      <ProximamenteCard titulo="Riego inteligente" descripcion="El control de riego y el pronóstico por lote todavía no están disponibles." />
    </div>
  )
}
