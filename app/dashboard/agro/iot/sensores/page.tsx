import { ProximamenteCard } from "@/components/agro/proximamente-card"

export default function AgroIoTSensoresPage() {
  return (
    <div className="space-y-4 p-4">
      <h1 className="text-lg sm:text-xl font-semibold tracking-tight">Sensores IoT</h1>
      <ProximamenteCard titulo="Sensores IoT" descripcion="La lectura de sensores de campo todavía no está disponible." />
    </div>
  )
}
