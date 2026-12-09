import { permanentRedirect } from "next/navigation"

export default function RegistroRedirectPage() {
  permanentRedirect("/login/register")
}
