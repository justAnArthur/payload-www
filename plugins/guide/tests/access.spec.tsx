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

const makePayload = (adminAccess?: () => boolean) => ({
  config: {
    admin: { user: 'users', routes: { login: '/login', unauthorized: '/unauthorized' } },
    routes: { admin: '/admin', api: '/api' },
    collections: [{ slug: 'users', labels: { plural: 'Users' }, fields: [] }, { slug: 'secrets', labels: { plural: 'Secrets' }, fields: [] }],
    globals: [],
    custom: { guide: resolveOptions() }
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
