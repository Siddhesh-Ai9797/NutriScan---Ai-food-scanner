import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Bodoni_Moda, DM_Sans, Gloock, Young_Serif } from 'next/font/google'
import './globals.css'
import { AuthProvider } from '@/lib/auth'
import { StoreProvider } from '@/lib/store'
import { AppStartup } from '@/components/nutriscan/app-startup'
import { APP_NAME } from "@/lib/site"
import { DAY_COLORS, DAY_PART_SCRIPT } from "@/lib/day-part"
import { DayTheme } from "@/lib/use-day-part"

const body = DM_Sans({ variable: '--font-body', subsets: ['latin'] })
// One heading font for each time of day. Only the one in use is downloaded.
const morning = Gloock({ variable: '--font-morning', weight: '400', subsets: ['latin'], preload: false })
const afternoon = Young_Serif({ variable: '--font-afternoon', weight: '400', subsets: ['latin'], preload: false })
const evening = Bodoni_Moda({ variable: '--font-evening', weight: '500', style: 'italic', subsets: ['latin'], preload: false })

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
  themeColor: DAY_COLORS.morning,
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
      className={`${body.variable} ${morning.variable} ${afternoon.variable} ${evening.variable}`}
    >
      <head>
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