import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Clock } from "lucide-react"

/**
 * Placeholder honesto para funciones agro que todavía no tienen backend
 * (clima, NDVI, sensores, riego, maquinaria). No consulta APIs inexistentes
 * ni muestra datos simulados.
 */
export function ProximamenteCard({ titulo, descripcion }: { titulo: string; descripcion?: string }) {
  return (
    <Card className="border-dashed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock className="h-4 w-4 text-muted-foreground" />
          {titulo}
          <Badge variant="outline" className="text-[10px]">Próximamente</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {descripcion ?? "Esta función todavía no está disponible. La estamos preparando para una próxima versión."}
      </CardContent>
    </Card>
  )
}
