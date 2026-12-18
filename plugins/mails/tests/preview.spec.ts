import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { suppress, writeState } from '../src/send/suppression'
import { hashEmail } from '../src/token'
import { type App, SECRET, createContact, createMail, createMessage, fakeTransport, richText, startApp } from './app'

/** Who may read messages, and who may only see mails. */
const readers = ({ req }: { req: { user?: unknown } }) => (req.user as { role?: string } | null)?.role === 'reader'

let app: App
let reader: string
let designer: string
beforeAll(async () => {
  app = await startApp({
    senders: { main: { brand: 'acme', from: { name: 'Robin', email: 'robin@acme.example' }, bcc: ['me@acme.example'], transport: fakeTransport(undefined, { copies: true }).transport, dailyCap: 9, coldSpacingMinutes: 1 } },
    access: { read: readers, edit: readers, send: readers }
  })
  reader = await app.login('users', 'reader@acme.example', { role: 'reader' })
  designer = await app.login('users', 'designer@acme.example', { role: 'designer' })
}, 60_000)
afterAll(() => app.stop())

const hero = {
  blockType: 'mailHero', url: '{{values.picture}}', alt: 'Home page of {{contact.site}}', hasScore: true,
  label: 'Score', score: '{{values.score}}', of: 'of 100', site: '{{contact.site}}', max: 100
}
const design = (subject = 'For {{contact.name}}') => ({
  kind: 'cold', brand: 'acme', subject,
  blocks: [
    hero,
    { blockType: 'mailHeading', text: '{{values.title}}' },
    { blockType: 'mailText', content: richText('I looked at {{values.openingWords}}.') },
    { blockType: 'mailFindings', from: 'message' }
  ]
})
const preview = (body: object, token = reader) => app.request('POST', '/mails/render', { token, body: { locale: 'en', ...body } })

describe('with samples', () => {
  it('looks like a mail: no placeholder is left, the picture is drawn, the score is a number', async () => {
    const { status, json } = await preview({ data: design() })
    expect(status).toBe(200)
    expect(json.problems).toEqual([])
    expect(json.html).not.toContain('{{')
    expect(json.html).toContain('For Jana Example')
    expect(json.html).toContain('>title</h1>')
    expect(json.html).toContain('I looked at opening words.')
    expect(json.html).toMatch(/<img src="data:image\/svg\+xml,[^"]*" alt="Home page of studio\.example"/)
    expect(json.html).toMatch(/>72<span/)
    expect(json.html).toContain('width="72%"')
    expect(json.open).toEqual(expect.arrayContaining(['{{contact.name}}', '{{values.picture}}', '{{values.score}}', '{{values.title}}']))
  })

  it('has findings like those of the latest message of the mail', async () => {
    const mail = await createMail(app.payload, design())
    expect((await preview({ data: design(), id: mail.id })).json.html).toContain('Source: name of the source')

    const contact = await createContact(app.payload)
    await createMessage(app.payload, {
      mail: mail.id, contact: contact.id,
      findings: [{ title: 'a', observed: 'b', withoutSource: true }, { title: 'c', observed: 'd', withoutSource: true }]
    })
    const { json } = await preview({ data: design(), id: mail.id })
    expect(json.html).not.toContain('Source:')
    expect(json.html.match(/Visitors can order|shows up a second sooner|A new customer can call/g)).toHaveLength(2)
  })

  it('says in which languages a mail has text', async () => {
    const mail = await createMail(app.payload, design())
    expect((await preview({ data: { ...design(), subject: '' }, id: mail.id })).json.textIn).toEqual(['en'])
  })
})

describe('with a message', () => {
  const setUp = async (language = 'en') => {
    const mail = await createMail(app.payload, design())
    const contact = await createContact(app.payload, { name: 'Petra', site: 'shop.example', language })
    const values = [
      { key: 'picture', value: 'https://acme.example/shop.png' }, { key: 'score', value: '41' },
      { key: 'title', value: 'Three things on shop.example' }, { key: 'openingWords', value: 'your shop' }
    ]
    const findings = [{ title: 'Slow', observed: 'See [the test](https://acme.example/t).', withoutSource: true }]
    const message = await createMessage(app.payload, { mail: mail.id, contact: contact.id, values, findings })
    return { mail, contact, message }
  }

  it('fills the form as it stands, as the review of the message shows it, and changes nothing', async () => {
    const { mail, message } = await setUp()
    const before = await app.payload.findByID({ collection: 'mail-messages', id: message.id })
    const unsaved = design('Unsaved, for {{contact.name}}')
    const { status, json } = await preview({ data: unsaved, id: mail.id, message: message.id })
    expect(status).toBe(200)
    expect(json.problems).toEqual([])
    expect(json.html).toContain('Unsaved, for Petra')
    expect(json.html).toContain('<img src="https://acme.example/shop.png"')
    expect(json.html).toMatch(/>41<span/)
    expect(json.html).toContain('the test</a>')
    expect(json.html).not.toContain('Source:')

    // the same as the review, but for the subject that is not saved
    const review = await app.request('GET', `/mail-messages/${message.id}/review`, { token: reader })
    expect(json.html.replace(/opt-out\/en\/[^"]+/, '')).toBe(
      review.json.html.replace('For Petra', 'Unsaved, for Petra').replace(/opt-out\/en\/[^"]+/, '')
    )
    expect(await app.payload.findByID({ collection: 'mail-messages', id: message.id })).toEqual(before)
  })

  it('shows the copies of the message, the note on its opt-out link, and a copy that may not go', async () => {
    const { mail, message } = await setUp()
    await app.payload.update({ collection: 'mail-messages', id: message.id, data: { cc: [{ email: 'robin@partner.example' }] } })
    const { json } = await preview({ data: design(), id: mail.id, message: message.id })
    expect(json).toMatchObject({ cc: ['robin@partner.example'], bcc: ['me@acme.example'], problems: [] })
    expect(json.html).toContain('The link is for the recipient, not for those in copy.')

    await suppress(app.payload, hashEmail(SECRET, 'robin@partner.example'), 'optedOut')
    expect((await preview({ data: design(), id: mail.id, message: message.id })).json.problems)
      .toEqual(['The copy to robin@partner.example is on the suppression list.'])

    const review = await app.request('GET', `/mail-messages/${message.id}/review`, { token: reader })
    expect(review.json).toMatchObject({ cc: ['robin@partner.example'], bcc: ['me@acme.example'] })
    expect(review.json.problems).toEqual(['The copy to robin@partner.example is on the suppression list.'])
  })

  it('shows what keeps the message from going out', async () => {
    const { mail, message } = await setUp()
    const { json } = await preview({ data: { ...design(), blocks: [...design().blocks, { blockType: 'mailButton', label: 'x', url: '{{values.none}}' }] }, id: mail.id, message: message.id })
    expect(json.problems.join()).toContain('{{values.none}} has no value')
  })

  it('shows the saved mail for a contact of another language, and says so', async () => {
    const { mail, message } = await setUp('sk')
    await app.payload.update({ collection: 'mails', id: mail.id, locale: 'sk', data: { subject: 'Pre {{contact.name}}', blocks: (await app.payload.findByID({ collection: 'mails', id: mail.id, locale: 'en' })).blocks } })
    const { json } = await preview({ data: design('Unsaved'), id: mail.id, message: message.id })
    expect(json.html).toContain('<title>Pre Petra</title>')
    expect(json.note).toContain('The contact reads SK')
  })

  it('shows an approved message as it was approved', async () => {
    const { mail, message } = await setUp()
    await writeState(app.payload, message.id, { status: 'approved', html: '<p>As approved</p>', text: 'x', images: { 'https://acme.example/a.png': 'h' } })
    const { json } = await preview({ data: design('Changed since'), id: mail.id, message: message.id })
    expect(json).toMatchObject({ html: '<p>As approved</p>', problems: [], images: { 'https://acme.example/a.png': 'h' }, note: expect.stringContaining('This message is approved.') })
  })

  it.each([{ id: { not_equals: 0 } }, { id: [2] }, { message: { not_equals: 0 } }])('refuses an id that is none: %o', async (body) => {
    expect((await preview({ data: design(), ...body })).status).toBe(400)
  })

  it('only for those who may read messages, and only of this mail', async () => {
    const { mail, message } = await setUp()
    const other = await createMail(app.payload, design())
    expect((await preview({ data: design(), id: mail.id, message: message.id }, designer)).status).toBe(403)
    expect((await preview({ data: design(), id: other.id, message: message.id })).status).toBe(422)
    expect((await preview({ data: design(), message: message.id })).status).toBe(422)
    expect((await preview({ data: design(), id: mail.id, message: 999_999 })).status).toBe(404)
  })
})

it('keeps a long word inside the card on a phone, and the score on one line', async () => {
  const { json } = await preview({ data: design() })
  expect(json.html).toContain('padding:40px;overflow-wrap:anywhere')
  expect(json.html).toMatch(/letter-spacing:-2px;color:#ffffff;white-space:nowrap/)
  expect(json.html).toMatch(/line-height:22px;color:#ffffff;overflow-wrap:anywhere/)
})

it('writes a sample address in a mail link', async () => {
  const blocks = [{ blockType: 'mailButton', label: 'Write', url: 'mailto:{{contact.email}}' }, { blockType: 'mailButton', label: 'See', url: '{{values.page}}' }]
  const { json } = await preview({ data: { ...design(), blocks } })
  expect(json.html).toContain('href="mailto:jana%40studio.example"')
  expect(json.html).toContain('href="https://example.com/"')
})
