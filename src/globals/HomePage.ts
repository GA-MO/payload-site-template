import type { GlobalConfig } from 'payload'

export const HomePage: GlobalConfig = {
  slug: 'home-page',
  admin: {
    group: 'Pages'
  },
  // The SEO plugin appends its tab to the first `tabs` field; without one it adds an empty "Content" tab.
  fields: [{ type: 'tabs', tabs: [] }]
}
