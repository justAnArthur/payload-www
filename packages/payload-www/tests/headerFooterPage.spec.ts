import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }))

import { FooterPage } from '../src/render/pages/FooterPage'
import { HeaderPage } from '../src/render/pages/HeaderPage'

describe('header and footer of a global that is not published', () => {
  it.each([['HeaderPage', HeaderPage], ['FooterPage', FooterPage]])('%s renders without links', (_, Page) => {
    const html = renderToStaticMarkup(Page({ data: null, locale: 'en', routing: { locales: ['en'], defaultLocale: 'en' } } as never))
    expect(html).not.toContain('<a')
  })
})
