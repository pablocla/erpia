import { ProximamenteCard } from "@/components/agro/proximamente-card"

export default function AgroIoTMaquinariaPage() {
  return (
    <div className="space-y-4 p-4">
      <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Maquinaria conectada</h1>
      <ProximamenteCard titulo="Maquinaria conectada" descripcion="La telemetría de maquinaria todavía no está disponible." />
    </div>
  )
}
