import { SITE_DESCRIPTION } from './site'

export const PAGE_DESCRIPTIONS = {
  'home-page': SITE_DESCRIPTION
}

export type SeoGlobalSlug = keyof typeof PAGE_DESCRIPTIONS

function isSeoGlobal(slug: string): slug is SeoGlobalSlug {
  return Object.hasOwn(PAGE_DESCRIPTIONS, slug)
}

/** The fallback for the global slug the SEO plugin hands over; "" when it has none. */
export function pageDescription(globalSlug: string | undefined): string {
  return globalSlug && isSeoGlobal(globalSlug) ? PAGE_DESCRIPTIONS[globalSlug] : ''
}
