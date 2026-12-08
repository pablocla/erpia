import type { Metadata } from 'next'
import { Manrope, Fraunces, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { ThemeProvider } from '@/components/theme-provider'
import { ThemeConfigProvider } from '@/lib/theme-config'
import { Toaster } from '@/components/ui/toaster'
import { ReportErrorButton } from '@/components/report-error-button'
import { CommandPalette } from '@/components/command-palette'
import { PageTrackerProvider } from '@/components/page-tracker-provider'
import { MetaPixel } from '@/components/meta-pixel'
import { ChatWidget } from '@/components/chat-widget'
import { PublicIntakeBot } from '@/components/marketing/public-intake-bot'
import { getEffectiveLocale } from '@/lib/i18n/request-locale'
import { I18nProvider } from '@/components/i18n-provider'
import './globals.css'

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
})
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  preload: false,
})
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
  preload: false,
})

export const viewport = {
  themeColor: '#2563eb',
};

export const metadata: Metadata = {
  title: {
    default: 'Claver — Software de gestión, POS y Factura ARCA para Argentina',
    template: '%s | Claver',
  },
  description:
    'Software comercial y ERP para PyMEs en Argentina: punto de venta, stock, concesionarias, oficios, gimnasios y facturación electrónica ARCA.',
  keywords: [
    'Claver',
    'software PyME Argentina',
    'sistema POS Argentina',
    'factura electronica ARCA AFIP',
    'control de stock y caja',
    'software concesionaria autos Argentina',
    'software oficios servicios',
    'software gimnasio socios',
  ],
  authors: [{ name: 'Claver' }],
  openGraph: {
    title: 'Claver — Software de gestión, POS y Factura ARCA para Argentina',
    description:
      'Elegí tu rubro, probá la demo en vivo o activá tu plan desde $12.900/mes + IVA.',
    url: 'https://claver.com.ar',
    siteName: 'Claver',
    locale: 'es_AR',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Claver — Software de gestión, POS y Factura ARCA para Argentina',
    description:
      'POS, stock, concesionarias, oficios, gimnasios y factura electrónica ARCA en ARS.',
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Claver',
  },
  icons: {
    icon: [
      {
        url: '/icon.svg?v=4',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const locale = await getEffectiveLocale();
  const messageKey = locale === "en" || locale === "en-US" ? "en-US" : locale === "es-MX" ? "es-MX" : "es-AR"
  let messages;
  try {
    messages = (await import(`@/messages/${messageKey}.json`)).default;
  } catch {
    messages = (await import(`@/messages/es-AR.json`)).default;
  }

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className={`${manrope.variable} ${fraunces.variable} ${geistMono.variable} font-sans antialiased`}>
        <I18nProvider locale={locale} messages={messages}>
          <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
            <ThemeConfigProvider>
              <PageTrackerProvider>
                {children}
              </PageTrackerProvider>
              <MetaPixel />
              <CommandPalette />
              <ChatWidget />
              <PublicIntakeBot />
              <ReportErrorButton />
              <Toaster />
            </ThemeConfigProvider>
          </ThemeProvider>
        </I18nProvider>
        <Analytics />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistrations().then((regs) => {
                  for (let reg of regs) {
                    reg.unregister();
                  }
                });
              }
            `,
          }}
        />
      </body>
    </html>
  )
}
