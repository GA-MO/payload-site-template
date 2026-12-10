import type { Metadata } from 'next'
import { Suspense } from 'react'
import { connection } from 'next/server'
import { Inter } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { notFound } from 'next/navigation'
import 'lenis/dist/lenis.css'
import '../globals.css'
import { LenisProvider } from '@/components/providers/LenisProvider'
import { LOCALES, type Locale } from '@/i18n/config'
import { SITE_DESCRIPTION, SITE_TITLE, siteUrl } from '@/lib/site'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-graphik',
  display: 'swap'
})

// metadataBase comes from the runtime SERVER_URL, so it is resolved behind
// `await connection()` instead of in a static `metadata` export.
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

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }))
}

export default async function LocaleLayout({
  children,
  params
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!(LOCALES as readonly string[]).includes(locale)) notFound()

  return (
    <html lang={locale} className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className='flex min-h-full flex-col font-sans' suppressHydrationWarning>
        <NextIntlClientProvider locale={locale as Locale}>
          <LenisProvider>
            <Suspense>{children}</Suspense>
          </LenisProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
