import type { PayloadRequest } from 'payload'
import { isValidElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

class Redirect extends Error {
  constructor(readonly url: string) {
    super(`redirect ${url}`)
  }
}

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Redirect(url)
  },
  usePathname: () => '/'
}))
vi.mock('@payloadcms/next/templates', () => ({ DefaultTemplate: ({ children }: { children: ReactNode }) => children }))
vi.mock('@payloadcms/ui', () => ({
  Gutter: ({ children }: { children: ReactNode }) => children,
  Link: () => null,
  useConfig: () => ({}),
  useTranslation: () => ({})
}))

const { assetsEndpoint } = await import('../src/assets/endpoint')
const { GuideView } = await import('../src/view/GuideView')
const { resolveOptions } = await import('../src/options')

type User = { id: number; collection: string } | null

const makePayload = (adminAccess?: () => boolean, extra: Record<string, unknown> = {}) => ({
  config: {
    admin: { user: 'users', routes: { login: '/login', unauthorized: '/unauthorized' } },
    routes: { admin: '/admin', api: '/api' },
    collections: [{ slug: 'users', labels: { plural: 'Users' }, fields: [] }, { slug: 'secrets', labels: { plural: 'Secrets' }, fields: [] }],
    globals: [],
    custom: { guide: resolveOptions() },
    ...extra
  },
  collections: {
    users: { config: { access: adminAccess ? { admin: adminAccess } : {} } },
    customers: { config: { access: {} } }
  },
  importMap: {}
})

const endpointRequest = (user: User, file: string, adminAccess?: () => boolean) =>
  ({ user, payload: makePayload(adminAccess), routeParams: { file } }) as unknown as PayloadRequest

describe('assets endpoint', () => {
  const get = (user: User, file = 'dashboard.webp', adminAccess?: () => boolean) =>
    assetsEndpoint.handler(endpointRequest(user, file, adminAccess)) as Promise<Response>

  it('refuses requests without a user', async () => {
    expect((await get(null)).status).toBe(401)
  })

  it('refuses users of other auth collections and users denied by access.admin', async () => {
    expect((await get({ id: 1, collection: 'customers' })).status).toBe(403)
    expect((await get({ id: 1, collection: 'users' }, 'dashboard.webp', () => false)).status).toBe(403)
  })

  it('serves a bundled screenshot to admin users', async () => {
    const response = await get({ id: 1, collection: 'users' }, 'dashboard.webp', () => true)
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/webp')
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1000)
  })

  it('answers 404 for unknown files, prototype keys included', async () => {
    for (const file of ['nope.webp', 'constructor.webp', '__proto__.webp', 'dashboard.png']) {
      expect((await get({ id: 1, collection: 'users' }, file)).status, file).toBe(404)
    }
  })
})

describe('GuideView access', () => {
  let payload: ReturnType<typeof makePayload>
  beforeEach(() => {
    payload = makePayload()
  })

  const render = (user: User, canAccessAdmin: boolean, readable = ['users']) =>
    GuideView({
      initPageResult: {
        req: {
          user,
          payload,
          i18n: { language: 'en', fallbackLanguage: 'en' },
          t: (key: string) => key
        },
        permissions: {
          canAccessAdmin,
          collections: Object.fromEntries(readable.map((slug) => [slug, { read: true }])),
          globals: {}
        },
        visibleEntities: { collections: ['users', 'secrets'], globals: [] },
        locale: undefined
      },
      params: {},
      searchParams: {}
    } as never)

  const redirectOf = async (promise: Promise<unknown>) => {
    try {
      await promise
    } catch (error) {
      if (error instanceof Redirect) return error.url
      throw error
    }
    return undefined
  }

  it('sends a visitor without a user to the login, coming back to the guide', async () => {
    expect(await redirectOf(render(null, false))).toBe('/admin/login?redirect=%2Fadmin%2Fguide')
  })

  it('sends a user who may not use the admin to the unauthorized page', async () => {
    expect(await redirectOf(render({ id: 1, collection: 'customers' }, false))).toBe('/admin/unauthorized')
    expect(await redirectOf(render({ id: 1, collection: 'users' }, false))).toBe('/admin/unauthorized')
  })

  it('renders for an admin user, listing only collections the user can read', async () => {
    const pageText = async (readable: string[]) => {
      const page = (await render({ id: 1, collection: 'users' }, true, readable)) as { props: { children: unknown } }
      expect(isValidElement(page)).toBe(true)
      // the rendered tree, without the template's own props (they carry the whole config)
      return JSON.stringify(page.props.children, (_key, value) => (typeof value === 'function' ? undefined : value))
    }
    expect(await pageText(['users'])).toContain('Users')
    expect(await pageText(['users'])).not.toContain('Secrets')
    expect(await pageText(['users', 'secrets'])).toContain('Secrets')
  })
})

describe('GuideView language', () => {
  // Infinity Forwarding's setup: content locales sk (default), cs, de, en
  const infinity = {
    defaultLocale: 'sk',
    locales: ['sk', 'cs', 'de', 'en'].map((code) => ({ code, label: code.toUpperCase() }))
  }

  type Setup = { localization?: typeof infinity | null; options?: Parameters<typeof resolveOptions>[0] }

  const renderPage = async (locale: string | undefined, adminLanguage: string, { localization = infinity, options = {} }: Setup = {}) => {
    const extra = { custom: { guide: resolveOptions(options) }, ...(localization ? { localization } : {}) }
    const payload = makePayload(undefined, extra)
    const page = (await GuideView({
      initPageResult: {
        req: { user: { id: 1, collection: 'users' }, payload, locale, i18n: { language: adminLanguage, fallbackLanguage: 'en' }, t: (key: string) => key },
        permissions: { canAccessAdmin: true, collections: { users: { read: true } }, globals: {} },
        visibleEntities: { collections: ['users'], globals: [] },
        locale: undefined
      },
      params: {},
      searchParams: {}
    } as never)) as { props: { children: unknown } }
    return JSON.stringify(page.props.children, (_key, value) => (typeof value === 'function' ? undefined : value))
  }

  const pageLanguage = async (...args: Parameters<typeof renderPage>) => {
    const tree = await renderPage(...args)
    const lang = /"lang":"([\w-]+)"/.exec(tree)?.[1]
    // the page title follows the same language as the built-in chapters
    expect(tree).toContain(lang === 'sk' ? '"title":"Návod"' : '"title":"Guide"')
    return lang
  }

  it('1. follows the selected content locale, not the admin language', async () => {
    expect(await pageLanguage('sk', 'en')).toBe('sk')
    expect(await pageLanguage('en', 'sk')).toBe('en')
  })

  it('2. falls back to the default content locale for a locale without built-in texts', async () => {
    expect(await pageLanguage('cs', 'en')).toBe('sk')
    expect(await pageLanguage('de', 'en')).toBe('sk')
  })

  it('3. falls back to the admin language when neither locale has built-in texts', async () => {
    const localization = { defaultLocale: 'cs', locales: [{ code: 'cs', label: 'CS' }, { code: 'de', label: 'DE' }] }
    expect(await pageLanguage('de', 'sk', { localization })).toBe('sk')
  })

  it('4. falls back to English', async () => {
    const localization = { defaultLocale: 'cs', locales: [{ code: 'cs', label: 'CS' }, { code: 'de', label: 'DE' }] }
    expect(await pageLanguage('de', 'uk', { localization })).toBe('en')
  })

  it('follows the admin language when the config is not localized', async () => {
    expect(await pageLanguage(undefined, 'sk', { localization: null })).toBe('sk')
    expect(await pageLanguage(undefined, 'en', { localization: null })).toBe('en')
  })

  it('matches region-tagged locales by their base language', async () => {
    const localization = { defaultLocale: 'sk-SK', locales: [{ code: 'sk-SK', label: 'SK' }, { code: 'de-AT', label: 'DE' }, { code: 'en-US', label: 'EN' }] }
    expect(await pageLanguage('en-US', 'sk', { localization })).toBe('en')
    expect(await pageLanguage('de-AT', 'en', { localization })).toBe('sk')
  })

  it('follows the admin language with `language: adminLanguage`', async () => {
    expect(await pageLanguage('sk', 'en', { options: { language: 'adminLanguage' } })).toBe('en')
    expect(await pageLanguage('en', 'sk', { options: { language: 'adminLanguage' } })).toBe('sk')
  })

  it('gives a host text its own language, and host chapters the admin and requested languages', async () => {
    const options = {
      chapters: [{
        id: 'ours',
        title: { en: 'Our chapter', cs: 'Naše kapitola' },
        content: (ctx: { language: string; requestedLanguage: string; guideLanguage: string }) =>
          `admin=${ctx.language} requested=${ctx.requestedLanguage} guide=${ctx.guideLanguage}`
      }]
    }
    const cs = await renderPage('cs', 'en', { options })
    expect(cs).toContain('"title":"Naše kapitola"')
    expect(cs).toContain('admin=en requested=cs guide=sk')
    // no `sk` text, so a Slovak page still shows the chapter's English title
    const sk = await renderPage('sk', 'en', { options })
    expect(sk).toContain('"title":"Our chapter"')
    expect(sk).toContain('admin=en requested=sk guide=sk')
  })
})
