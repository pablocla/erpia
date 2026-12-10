import type { Metadata } from "next"
import { leerCertificadoPublico } from "@/lib/fumigacion/certificado-publico"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Verificación de certificado",
  robots: { index: false, follow: false },
}

export default async function CertificadoPublicoPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const lectura = await leerCertificadoPublico(token)

  return (
    <main className="min-h-screen bg-neutral-100 px-4 py-10 text-neutral-900">
      <article className="mx-auto max-w-lg rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
        {lectura.status === 200 ? (
          <>
            <p className="text-sm font-semibold text-emerald-700">Certificado verificado</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Certificado de fumigación</h1>
            <p className="mt-1 text-sm text-neutral-500">{lectura.body.empresaNombre}</p>
            <dl className="mt-6 space-y-3 text-sm">
              <Fila label="Número de OT" value={lectura.body.numero} />
              <Fila label="Fecha" value={lectura.body.fecha} />
              <Fila label="Tipo de servicio" value={lectura.body.tipoServicio} />
              <Fila label="Vigencia" value={lectura.body.vigencia ?? "Sin vigencia informada"} />
              <Fila label="Estado" value={lectura.body.estado} />
              <Fila label="Domicilio del servicio" value={lectura.body.domicilioServicio} />
            </dl>
          </>
        ) : lectura.status === 410 ? (
          <>
            <p className="text-sm font-semibold text-amber-700">Enlace vencido</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Este certificado ya no se puede verificar</h1>
            <p className="mt-3 text-sm text-neutral-600">
              El código QR venció. Pedile a la empresa fumigadora un certificado nuevo.
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-red-700">No encontrado</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">No encontramos este certificado</h1>
            <p className="mt-3 text-sm text-neutral-600">
              El enlace es inválido o la orden no corresponde a la empresa que lo emitió.
            </p>
          </>
        )}
        <p className="mt-8 border-t border-neutral-100 pt-4 text-xs text-neutral-400">
          Verificación pública. No muestra teléfonos, precios ni datos de otros clientes.
        </p>
      </article>
    </main>
  )
}

function Fila({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[9.5rem_1fr] gap-3 border-b border-neutral-100 pb-2">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  )
}
