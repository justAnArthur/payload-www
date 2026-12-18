import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, getPayload, handleEndpoints, type Payload, type SanitizedConfig } from 'payload'

import { mailsPlugin } from '../src'
import type { Brand, MailKind, MailsPluginOptions, MailTransport, OutgoingMail } from '../src/types'

/** Runs a test file on Postgres. It needs an empty throwaway database for each file. */
const POSTGRES_URL = process.env.MAILS_TEST_POSTGRES_URL

export const SECRET = 'a-secret-that-is-only-used-in-these-tests'
export const ORIGIN = 'https://cms.example.com'

export const brand: Brand = {
  name: 'Acme',
  company: 'Acme Ltd',
  postalAddress: '1 Example Street, 811 01 Bratislava',
  privacyUrl: 'https://acme.example/privacy'
}

/** Keeps what it is given. `fail` makes the next send reject. */
export const fakeTransport = (kinds: MailKind[] = ['transactional', 'marketing', 'cold'], { inlineImages = false, copies = false } = {}) => {
  const sent: OutgoingMail[] = []
  const state: { fail?: Error; delay?: number } = {}
  const transport: MailTransport = {
    name: 'fake',
    kinds,
    mailbox: null,
    inlineImages,
    copies,
    send: async (mail) => {
      if (state.delay) await new Promise((resolve) => setTimeout(resolve, state.delay))
      if (state.fail) {
        const error = state.fail
        state.fail = undefined
        throw error
      }
      sent.push(mail)
      return { id: `<${sent.length}@fake>` }
    }
  }
  return { transport, sent, state }
}

export const startApp = async ({ transactions, localization = true, ...options }: Partial<MailsPluginOptions> & Pick<MailsPluginOptions, 'senders'> & {
  /** Off by default on SQLite, on by default on Postgres. */
  transactions?: boolean
  /** The site's own languages, `en` and `sk`. */
  localization?: boolean
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'mails-'))
  const config: SanitizedConfig = await buildConfig({
    secret: 'payload-secret-of-the-tests',
    db: POSTGRES_URL ? postgresAdapter({ pool: { connectionString: POSTGRES_URL }, push: true }) : sqliteAdapter({ client: { url: `file:${join(directory, 'test.db')}` }, push: true, transactionOptions: transactions ? {} : undefined }),
    editor: lexicalEditor(),
    telemetry: false,
    typescript: { autoGenerate: false },
    logger: { options: { level: 'silent' } },
    ...(localization && { localization: { locales: ['en', 'sk'], defaultLocale: 'en', fallback: true } }),
    admin: { user: 'users' },
    collections: [
      {
        slug: 'users',
        auth: true,
        access: { admin: ({ req }) => req.user?.role !== 'nobody' },
        fields: [{ name: 'role', type: 'text', saveToJWT: true }]
      },
      { slug: 'customers', auth: true, fields: [] }
    ],
    plugins: [
      mailsPlugin({
        secret: SECRET,
        serverURL: ORIGIN,
        brands: { acme: brand },
        countries: { SK: { cold: ['published', 'customer'] } },
        ...options
      })
    ]
  })
  const payload = await getPayload({ config, key: directory })

  /** A request through Payload's own router, as the browser would make it. */
  const request = async (method: string, path: string, { token, body }: { token?: string; body?: unknown } = {}) => {
    const response = await handleEndpoints({
      config,
      path: `/api${path.split('?')[0]}`,
      payloadInstanceCacheKey: directory,
      request: new Request(`${ORIGIN}/api${path}`, {
        method,
        headers: {
          ...(token && { authorization: `JWT ${token}` }),
          ...(body !== undefined && { 'content-type': 'application/json' })
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    })
    const text = await response.text()
    const json = response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : undefined
    return { status: response.status, text, json }
  }

  const login = async (collection: string, email: string, data: Record<string, unknown> = {}) => {
    await payload.create({ collection, data: { email, password: 'test', ...data } })
    const { token } = await payload.login({ collection, data: { email, password: 'test' } })
    return token!
  }

  const stop = async () => {
    await payload.destroy()
    rmSync(directory, { recursive: true, force: true })
  }

  return { config, payload, request, login, stop }
}

export type App = Awaited<ReturnType<typeof startApp>>

export const richText = (text: string, link?: { text: string; url: string }) => ({
  root: {
    type: 'root', format: '' as const, indent: 0, version: 1, direction: null,
    children: [
      {
        type: 'paragraph', format: '', indent: 0, version: 1, direction: null, textFormat: 0,
        children: [
          { type: 'text', text, format: 0, detail: 0, mode: 'normal', style: '', version: 1 },
          ...(link
            ? [{
                type: 'link', format: '', indent: 0, version: 3, direction: null, id: 'l1',
                fields: { linkType: 'custom', url: link.url },
                children: [{ type: 'text', text: link.text, format: 1, detail: 0, mode: 'normal', style: '', version: 1 }]
              }]
            : [])
        ]
      }
    ]
  }
})

let count = 0

export const createMail = (payload: Payload, data: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'mails',
    locale: 'en',
    data: {
      name: 'Test', kind: 'cold', brand: 'acme', subject: 'About {{contact.site}}',
      blocks: [{ blockType: 'mailText', content: richText('Hi {{contact.name}}, I looked at {{contact.site}}.') }],
      ...data
    }
  })

export const createContact = (payload: Payload, data: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'mail-contacts',
    data: {
      name: 'Jana', email: `jana${++count}@studio.example`, site: 'studio.example', country: 'SK', language: 'en',
      basis: 'published', source: 'https://studio.example/contact', ...data
    }
  })

export const createMessage = (payload: Payload, data: Record<string, unknown>) =>
  payload.create({ collection: 'mail-messages', depth: 0, data: { sender: 'main', ...data } as never })
