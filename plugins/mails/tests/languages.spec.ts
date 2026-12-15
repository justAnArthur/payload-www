import { afterAll, beforeAll, expect, it } from 'vitest'

import { type App, createContact, createMail, createMessage, fakeTransport, startApp } from './app'

// the site itself has only the locales `en` and `sk`; `cs` is a language of the mails alone
let app: App
let token: string
beforeAll(async () => {
  const { transport } = fakeTransport()
  const from = { name: 'A', email: 'a@acme.example' }
  app = await startApp({
    languages: ['en', 'cs'],
    senders: { main: { brand: 'acme', from, transport, dailyCap: 9, coldSpacingMinutes: 1 } }
  })
  token = await app.login('users', 'me@acme.example')
}, 60_000)
afterAll(() => app.stop())

const review = async (language: string) => {
  const mail = await createMail(app.payload, { language: 'cs' })
  const contact = await createContact(app.payload, { language })
  const { id } = await createMessage(app.payload, { mail: mail.id, contact: contact.id })
  return (await app.request('GET', `/mail-messages/${id}/review`, { token })).json
}

it('a mail in its own language goes to contacts of that language only', async () => {
  const same = await review('cs')
  expect(same.problems).toEqual([])
  expect(same.html).toContain('<html lang="cs">')
  expect(same.text).toContain('Odhlásit se')
  const other = await review('en')
  expect(other.hash).toBeUndefined()
  expect(other.problems).toEqual(['The mail is in "cs", but the language of the contact is "en".'])
})

it('the preview follows the language of the mail, not the locale of the admin', async () => {
  const data = { brand: 'acme', kind: 'cold', subject: 'x', blocks: [{ blockType: 'mailHeading', text: 'x' }] }
  const render = (language?: string) =>
    app.request('POST', '/mails/render', { token, body: { data: { ...data, language }, locale: 'sk' } })
  expect((await render('cs')).json.html).toContain('<html lang="cs">')
  expect((await render()).status).toBe(422)
})
