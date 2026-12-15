import { afterAll, beforeAll, expect, it } from 'vitest'

import { type App, createContact, createMail, createMessage, fakeTransport, startApp } from './app'

// with transactions a query outside of the hook's own one waits for a lock that the hook holds
let app: App
beforeAll(async () => {
  const { transport } = fakeTransport()
  const from = { name: 'A', email: 'a@acme.example' }
  app = await startApp({
    transactions: true,
    senders: { main: { brand: 'acme', from, transport, dailyCap: 1, coldSpacingMinutes: 1 } }
  })
}, 60_000)
afterAll(() => app.stop())

it('opting a contact out by hand works inside a transaction', async () => {
  const contact = await createContact(app.payload)
  const mail = await createMail(app.payload)
  const message = await createMessage(app.payload, { mail: mail.id, contact: contact.id })
  await app.payload.update({ collection: 'mail-contacts', id: contact.id, data: { status: 'optedOut' } })

  expect((await app.payload.findByID({ collection: 'mail-contacts', id: contact.id })).status).toBe('optedOut')
  expect((await app.payload.findByID({ collection: 'mail-messages', id: message.id })).status).toBe('cancelled')
  expect((await app.payload.count({ collection: 'mail-suppressions' })).totalDocs).toBe(1)
  await app.payload.delete({ collection: 'mail-contacts', id: contact.id })
  expect((await app.payload.count({ collection: 'mail-messages' })).totalDocs).toBe(0)
})
