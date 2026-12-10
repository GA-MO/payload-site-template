import type { MetadataRoute } from 'next'
import { connection } from 'next/server'
import { siteUrl } from '@/lib/site'

export default async function robots(): Promise<MetadataRoute.Robots> {
  // Defer to request time so SERVER_URL is read at runtime, not baked at build —
  // the same image then serves any domain.
  await connection()
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api'],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  }
}
