import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Bodoni_Moda, DM_Sans } from 'next/font/google'
import './globals.css'
import { AuthProvider } from '@/lib/auth'
import { StoreProvider } from '@/lib/store'
import { AppStartup } from '@/components/nutriscan/app-startup'
import { APP_NAME } from "@/lib/site"
import { DAY_COLORS, DAY_PART_SCRIPT } from "@/lib/day-part"
import { DayTheme } from "@/lib/use-day-part"

const body = DM_Sans({ variable: '--font-body', subsets: ['latin'] })
const heading = Bodoni_Moda({ variable: '--font-heading', weight: '500', style: 'italic', subsets: ['latin'] })

export const metadata: Metadata = {
  title: `${APP_NAME} | AI Food Nutrition Scanner`,
  description:
    'Scan any meal to instantly estimate calories and macros, track your daily intake, and log meals.',
  icons: {
    icon: '/icon-192.png',
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${body.variable} ${heading.variable}`}
    >
      <head>
        {/* Written by hand, because Next.js puts back its own copy on every page change. */}
        <meta name="theme-color" content={DAY_COLORS.morning} suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: DAY_PART_SCRIPT }} />
      </head>
      <body className="font-sans antialiased bg-background">
        <AppStartup />
        <DayTheme />
        <AuthProvider>
          <StoreProvider>
            {children}
          </StoreProvider>
        </AuthProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}