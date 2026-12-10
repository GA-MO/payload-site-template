import type { Metadata } from 'next'
import { connection } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { mediaUrl } from '@/lib/media'
import { PAGE_DESCRIPTIONS, type SeoGlobalSlug } from '@/lib/page-description'
import { OG_IMAGE_PATH, SITE_DESCRIPTION, SITE_TITLE, siteUrl } from '@/lib/site'
import type { HomePage } from '@/payload-types'

/** Build a route's metadata.
 *
 *  Next does NOT deep-merge metadata between a layout and a page — it replaces
 *  whole objects. So a page that exports only `title` + `description` inherits the
 *  root layout's entire `openGraph` block (wrong og:url, wrong share card), while
 *  a page that declares a *partial* `openGraph` silently drops og:image. Every
 *  route therefore has to restate the complete block, which is what this does from
 *  one title/description/path — call it instead of hand-writing `openGraph`.
 *
 *  `meta` is the editor's SEO tab: any field filled there wins over the page's own.
 *
 *  `await connection()` keeps the route out of the build-time prerender so the
 *  origin comes from the runtime SERVER_URL (see `siteUrl`).
 *
 *  `path` is the canonical pathname, e.g. `/works/foo`. Resolved against
 *  `metadataBase`, which the root layout sets.
 */
export async function pageMetadata({
  title: pageTitle,
  description: pageDescription = SITE_DESCRIPTION,
  path,
  image: pageImage = OG_IMAGE_PATH,
  meta
}: {
  title: string
  description?: string
  path: string
  image?: string
  meta?: HomePage['meta']
}): Promise<Metadata> {
  await connection()
  const url = `${siteUrl()}${path}`
  const title = meta?.title || pageTitle
  const description = meta?.description || pageDescription
  const image = mediaUrl(meta?.image, 'card') ?? pageImage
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

/** `pageMetadata` for a page backed by a page global with an SEO tab. An empty
 *  description field falls back to the global's PAGE_DESCRIPTIONS entry, the same
 *  text the admin's "Auto-generate" button fills in. */
export async function globalMetadata(
  slug: SeoGlobalSlug,
  page: { title: string; path: string }
): Promise<Metadata> {
  await connection()
  const payload = await getPayload({ config })
  const global = await payload.findGlobal({ slug, depth: 1 })
  return pageMetadata({ ...page, description: PAGE_DESCRIPTIONS[slug], meta: global.meta })
}
