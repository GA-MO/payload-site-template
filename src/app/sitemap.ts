import type { MetadataRoute } from 'next'
import { connection } from 'next/server'
import { siteUrl } from '@/lib/site'

// Add a collection's documents by querying Payload here — keeping the
// `await connection()` above it, so new docs appear on every crawl without a
// redeploy and `next build` never needs the database.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection()
  return [{ url: siteUrl(), lastModified: new Date() }]
}
