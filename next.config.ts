import type { NextConfig } from 'next'
import { withPayload } from '@payloadcms/next/withPayload'

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker runtime stage.
  output: 'standalone',
  // DO NOT enable `cacheComponents`. Next 16's Cache Components renders modals
  // through React `<Activity>`, which breaks Payload admin's portal-based upload
  // and relationship drawers — "Choose from existing" opens, then fails to mount
  // SILENTLY (no console error, the server action still returns 200).
  // Keeping the DB out of `next build` is the job of `await connection()` in every
  // server data path (src/lib/*, pages), NOT of this flag. See AGENTS.md §2.
  // Force `jose` into the traced node_modules; Payload's auth statically imports
  // it and Turbopack's standalone build otherwise omits it.
  // See https://github.com/vercel/next.js/issues/88844.
  outputFileTracingIncludes: {
    '**': ['./node_modules/jose/**/*']
  },
  // Payload already emits sized WebP q85 renditions (src/collections/Media.ts);
  // /_next/image would re-encode them a second time and visibly soften them.
  images: { unoptimized: true },
  // AGENTS.md is hand-curated and already opens with the same docs pointer;
  // without these `next dev` appends two managed blocks to it on every run.
  agentRules: false,
  experimental: { agentUpgrade: false }
}

export default withPayload(nextConfig)
