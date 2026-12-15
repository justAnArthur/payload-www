import { afterAll, beforeAll, expect, it } from 'vitest'

import { type App, fakeTransport, startApp } from './app'

// apart from access.spec.ts: Payload sets up the SQLite schema once per process
let app: App
beforeAll(async () => {
  const { transport } = fakeTransport()
  const from = { name: 'A', email: 'a@acme.example' }
  app = await startApp({ senders: { main: { brand: 'acme', from, transport, dailyCap: 1, coldSpacingMinutes: 1 } } })
}, 60_000)
afterAll(() => app.stop())

it('without `access`, only users who can open the admin get in', async () => {
  const admin = await app.login('users', 'admin@acme.example')
  const nobody = await app.login('users', 'nobody@acme.example', { role: 'nobody' })
  const customer = await app.login('customers', 'customer@shop.example')

  expect((await app.request('GET', '/mails', { token: admin })).status).toBe(200)
  expect((await app.request('POST', '/mail-messages/1/send', { token: admin })).status).toBe(404)
  for (const token of [nobody, customer, undefined]) {
    expect((await app.request('GET', '/mails', { token })).status).toBe(403)
    expect((await app.request('POST', '/mail-messages/1/send', { token })).status).toBe(403)
  }
})
