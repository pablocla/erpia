import { ProximamenteCard } from "@/components/agro/proximamente-card"

export default function AgroIoTPage() {
  return (
    <div className="space-y-4 p-4">
      <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Agro IoT Center</h1>
      <ProximamenteCard titulo="Agro IoT Center" descripcion="Mapa de lotes, sensores, riego, clima y NDVI todavía no están disponibles. Los lotes se gestionan desde Agro → Lotes." />
    </div>
  )
}
