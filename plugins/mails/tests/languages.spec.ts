import { afterAll, beforeAll, expect, it } from 'vitest'

import { type App, createContact, createMail, createMessage, fakeTransport, startApp } from './app'

// a site with one language and no `localization`; the mails have two of their own
let app: App
let token: string
const { transport, sent } = fakeTransport()
beforeAll(async () => {
  const from = { name: 'A', email: 'a@acme.example' }
  app = await startApp({
    localization: false,
    languages: ['en', 'cs'],
    senders: { main: { brand: 'acme', from, transport, dailyCap: 99, coldSpacingMinutes: 1 } }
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

const post = (id: number | string, action: string, body: object = {}) =>
  app.request('POST', `/mail-messages/${id}/${action}`, { token, body })

const approved = async (mail: object, contact: object = {}) => {
  const person = await createContact(app.payload, { language: 'cs', ...contact })
  const { id } = await createMessage(app.payload, {
    mail: (await createMail(app.payload, { language: 'cs', ...mail })).id, contact: person.id
  })
  const { json } = await app.request('GET', `/mail-messages/${id}/review`, { token })
  expect((await post(id, 'approve', { hash: json.hash })).status).toBe(200)
  return { id, person }
}

it('sends, and opts out on a page in the language of the mail', async () => {
  const { id, person } = await approved({}, { country: 'SK' })
  expect((await post(id, 'send')).status).toBe(200)
  const { pathname } = new URL(sent.at(-1)!.headers['List-Unsubscribe'].slice(1, -1))
  const path = pathname.replace('/api', '')
  expect((await app.request('GET', path)).text).toContain('Odhlásit se')
  expect((await app.request('POST', path)).text).toContain('Hotovo.')
  expect((await app.payload.findByID({ collection: 'mail-contacts', id: person.id })).status).toBe('optedOut')
})

it.each([
  ['cold', {}],
  ['transactional', { basis: 'customer' }]
])('does not send an approved %s mail once the contact has another language', async (kind, contact) => {
  const { id, person } = await approved({ kind }, contact)
  await app.payload.update({ collection: 'mail-contacts', id: person.id, data: { language: 'en' } })
  sent.length = 0
  const { status, text } = await post(id, 'send')
  expect([status, text]).toEqual([422, expect.stringContaining('The language of the contact changed since the approval.')])
  expect(sent).toHaveLength(0)
})

it('says before the first mail goes that the follow-up is in another language', async () => {
  const contact = await createContact(app.payload, { language: 'cs' })
  const { id } = await createMessage(app.payload, {
    mail: (await createMail(app.payload, { language: 'cs' })).id, contact: contact.id,
    followUp: { mail: (await createMail(app.payload, { language: 'en' })).id }
  })
  const { json } = await app.request('GET', `/mail-messages/${id}/review`, { token })
  expect(json.problems).toEqual(['The follow-up mail is in "en", but the language of the contact is "cs".'])
})
