import { afterAll, beforeAll, expect, it } from 'vitest'

import { checkOptOut, optOut } from '../src/optOut'
import { type App, createContact, createMail, createMessage, fakeTransport, ORIGIN, startApp } from './app'

// a host that shows the opt-out page itself, with paths that also have an `&` to escape
let app: App
let token: string
const { transport, sent } = fakeTransport()
beforeAll(async () => {
  app = await startApp({
    optOut: {
      page: ({ language, token }) => `/${language}/bye?from=mail&token=${token}`,
      oneClick: ({ token }) => `/hooks/bye?token=${token}`
    },
    senders: {
      main: { brand: 'acme', from: { name: 'A', email: 'a@acme.example' }, transport, dailyCap: 9, coldSpacingMinutes: 1 }
    }
  })
  token = await app.login('users', 'me@acme.example')
}, 60_000)
afterAll(() => app.stop())

it('the mail links to the page of the host, and its button to the address that takes the POST', async () => {
  const contact = await createContact(app.payload)
  const { id } = await createMessage(app.payload, { mail: (await createMail(app.payload)).id, contact: contact.id })
  const post = (action: string, body: object = {}) => app.request('POST', `/mail-messages/${id}/${action}`, { token, body })

  await post('test')
  const testLink = new URL(sent[0].headers['List-Unsubscribe'].slice(1, -1))
  expect(await optOut(app.payload, testLink.searchParams.get('token')!)).toBe('test')

  const { json } = await app.request('GET', `/mail-messages/${id}/review`, { token })
  expect(json.problems).toEqual([])
  expect((await post('approve', { hash: json.hash })).status).toBe(200)
  expect((await post('send')).status).toBe(200)

  const { headers, html, text } = sent[1]
  const link = new URL(headers['List-Unsubscribe'].slice(1, -1))
  const signed = link.searchParams.get('token')!
  expect(link.href).toBe(`${ORIGIN}/hooks/bye?token=${signed}`)
  expect(text).toContain(`${ORIGIN}/en/bye?from=mail&token=${signed}`)
  expect(html).toContain(`href="${ORIGIN}/en/bye?from=mail&amp;token=${signed}"`)

  const status = async () => (await app.payload.findByID({ collection: 'mail-contacts', id: contact.id })).status
  // the config is all there is when the database cannot be reached
  expect(checkOptOut({ config: app.config }, signed)).toBe('valid')
  expect(checkOptOut({ config: app.config }, `${signed}x`)).toBe('invalid')
  expect(await status()).toBe('active')
  expect(await optOut(app.payload, `${signed}x`)).toBe('invalid')
  expect(await status()).toBe('active')
  expect(await optOut(app.payload, signed)).toBe('valid')
  expect(await status()).toBe('optedOut')
})

it('the actions and the secret do not reach the browser', async () => {
  const { createClientConfig } = await import('payload')
  const client = createClientConfig({ config: app.config, i18n: { t: (key: string) => key } as never, importMap: {}, user: true })
  expect(client).not.toHaveProperty('custom')
})
