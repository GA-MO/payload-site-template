import type { Metadata } from 'next'
import { Suspense } from 'react'
import { connection } from 'next/server'
import { Inter } from 'next/font/google'
import 'lenis/dist/lenis.css'
import './globals.css'
import { LenisProvider } from '@/components/providers/LenisProvider'
import { SITE_DESCRIPTION, SITE_TITLE, siteUrl } from '@/lib/site'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-graphik',
  display: 'swap'
})

// `generateMetadata`, not a static `metadata` export: metadataBase has to come
// from the runtime SERVER_URL, so it must be resolved behind `await connection()`.
export async function generateMetadata(): Promise<Metadata> {
  await connection()
  return {
    metadataBase: new URL(siteUrl()),
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    openGraph: {
      type: 'website',
      url: '/',
      siteName: SITE_TITLE,
      title: SITE_TITLE,
      description: SITE_DESCRIPTION
    }
  }
}

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang='en' className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className='flex min-h-full flex-col font-sans' suppressHydrationWarning>
        <LenisProvider>
          <Suspense>{children}</Suspense>
        </LenisProvider>
      </body>
    </html>
  )
}
