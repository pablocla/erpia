import { defaultCache } from "@serwist/next/worker"
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist"
import { Serwist, StaleWhileRevalidate } from "serwist"

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
  }
}

declare const self: any

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  // Preload de navegación + cache de /dashboard rompe rutas (oficios, etc.):
  // FetchEvent rejected. Solo el POS usa cache de páginas.
  navigationPreload: false,
  runtimeCaching: [
    ...defaultCache,
    {
      // Estrategia StaleWhileRevalidate para páginas principales del POS
      matcher: ({ url }: any) => url.pathname.startsWith("/dashboard/pos"),
      handler: new StaleWhileRevalidate({
        cacheName: "pos-pages-cache",
        expiration: {
          maxEntries: 50,
          maxAgeSeconds: 60 * 60 * 24 * 30, // 30 días
        },
      } as any),
    },
  ] as any,
})

function shouldBypassSw(request: Request, url: URL): boolean {
  if (request.method !== "GET") return true
  if (url.origin !== self.location?.origin) return true
  if (url.pathname.startsWith("/api/")) return true
  if (url.pathname.startsWith("/login")) return true
  if (url.pathname.startsWith("/_next/data/")) return true
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return true
  if (url.pathname === "/" || url.pathname === "") return true
  if (url.pathname.startsWith("/claver-cloud")) return true
  if (url.pathname.startsWith("/dashboard") && !url.pathname.startsWith("/dashboard/pos")) {
    return true
  }
  return false
}

self.addEventListener("install", (event: any) => {
  serwist.handleInstall(event)
})

self.addEventListener("activate", (event: any) => {
  serwist.handleActivate(event)
})

self.addEventListener("fetch", (event: any) => {
  try {
    const url = new URL(event.request.url)
    if (shouldBypassSw(event.request, url)) return
  } catch {
    return
  }
  serwist.handleFetch(event)
})
