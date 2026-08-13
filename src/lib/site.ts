/** Site-wide identity + origin. One place to change per project. */

export const SITE_TITLE = 'Payload Site Template'
export const SITE_DESCRIPTION = 'A Figma + Payload + Next.js starter.'

/** Default share image, relative to `public/`. Add the file during bootstrap —
 *  a missing og:image is invisible until someone pastes a link into Slack. */
export const OG_IMAGE_PATH = '/images/og-image.jpg'

/** Public origin of the site, no trailing slash.
 *
 *  Read from `SERVER_URL` at REQUEST time, never `NEXT_PUBLIC_*` — a
 *  `NEXT_PUBLIC_` var is inlined into the bundle during `next build`, which pins
 *  one Docker image to one domain and forces a rebuild to change it. Callers must
 *  `await connection()` first so Next keeps the route out of the build-time
 *  prerender and this reads the runtime environment.
 */
export function siteUrl(): string {
  return (process.env.SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')
}
