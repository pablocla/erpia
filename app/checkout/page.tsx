import { permanentRedirect } from "next/navigation"

export default function CheckoutRedirectPage() {
  permanentRedirect("/login/register?activar=pos.core&next=/dashboard/mi-plan")
}
