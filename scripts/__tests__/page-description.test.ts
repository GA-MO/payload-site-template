import { describe, expect, it } from 'vitest'

import { PAGE_DESCRIPTIONS, pageDescription } from '../../src/lib/page-description'
import { SITE_DESCRIPTION } from '../../src/lib/site'

describe('pageDescription', () => {
  it('returns the page fallback for a global with an SEO tab', () => {
    expect(pageDescription('home-page')).toBe(SITE_DESCRIPTION)
    expect(pageDescription('home-page')).toBe(PAGE_DESCRIPTIONS['home-page'])
  })

  it.each([undefined, '', 'unknown-page', 'toString', '__proto__', 'constructor', 'HOME-PAGE'])(
    'returns "" for %s',
    (slug) => {
      expect(pageDescription(slug)).toBe('')
    }
  )
})
