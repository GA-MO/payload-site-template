import type { MetadataRoute } from 'next'
import { connection } from 'next/server'
import { LOCALES } from '@/i18n/config'
import { getPathname } from '@/i18n/navigation'
import { siteUrl } from '@/lib/site'

// One URL per locale; getPathname applies the routing's localePrefix. Add a
// collection's documents below `await connection()` so `next build` never needs
// the database and the origin is the runtime SERVER_URL.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection()
  return LOCALES.map((locale) => ({
    url: `${siteUrl()}${getPathname({ href: '/', locale })}`,
    lastModified: new Date()
  }))
}
