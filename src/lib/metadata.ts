import type { Metadata } from 'next'
import { connection } from 'next/server'
import { OG_IMAGE_PATH, SITE_DESCRIPTION, SITE_TITLE, siteUrl } from '@/lib/site'

/** Build a route's metadata.
 *
 *  Next does NOT deep-merge metadata between a layout and a page — it replaces
 *  whole objects. So a page that exports only `title` + `description` inherits the
 *  root layout's entire `openGraph` block (wrong og:url, wrong share card), while
 *  a page that declares a *partial* `openGraph` silently drops og:image. Every
 *  route therefore has to restate the complete block, which is what this does from
 *  one title/description/path — call it instead of hand-writing `openGraph`.
 *
 *  `await connection()` keeps the route out of the build-time prerender so the
 *  origin comes from the runtime SERVER_URL (see `siteUrl`).
 *
 *  `path` is the canonical pathname, e.g. `/works/foo`. Resolved against
 *  `metadataBase`, which the root layout sets.
 */
export async function pageMetadata({
  title,
  description = SITE_DESCRIPTION,
  path,
  image = OG_IMAGE_PATH
}: {
  title: string
  description?: string
  path: string
  image?: string
}): Promise<Metadata> {
  await connection()
  const url = `${siteUrl()}${path}`
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      siteName: SITE_TITLE,
      title,
      description,
      images: [{ url: image }]
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image]
    }
  }
}
