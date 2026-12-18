import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { writeState } from '../src/send/suppression'
import { type App, createContact, createMail, createMessage, fakeTransport, startApp } from './app'

const { transport, sent } = fakeTransport()
let app: App
let tokens: Record<'viewer' | 'editor' | 'boss' | 'nobody' | 'customer', string>
let message: number | string

const role = (...roles: string[]) => ({ req }: { req: { user?: unknown } }) =>
  roles.includes((req.user as { role?: string } | null)?.role ?? '')

beforeAll(async () => {
  app = await startApp({
    senders: {
      main: { brand: 'acme', from: { name: 'A', email: 'a@acme.example' }, transport, dailyCap: 50, coldSpacingMinutes: 1 }
    },
    access: { read: role('viewer', 'editor', 'boss'), edit: role('editor', 'boss'), send: role('boss') }
  })
  tokens = {
    viewer: await app.login('users', 'viewer@acme.example', { role: 'viewer' }),
    editor: await app.login('users', 'editor@acme.example', { role: 'editor' }),
    boss: await app.login('users', 'boss@acme.example', { role: 'boss' }),
    nobody: await app.login('users', 'nobody@acme.example', { role: 'nobody' }),
    customer: await app.login('customers', 'customer@shop.example')
  }
}, 60_000)
afterAll(() => app.stop())
beforeEach(async () => {
  sent.length = 0
  const mail = await createMail(app.payload)
  const contact = await createContact(app.payload)
  message = (await createMessage(app.payload, { mail: mail.id, contact: contact.id })).id
})

const everybody = ['viewer', 'editor', 'boss', 'nobody', 'customer', undefined] as const

describe('endpoints', () => {
  it.each([
    ['GET', 'review', ['viewer', 'editor', 'boss']],
    ['POST', 'test', ['editor', 'boss']],
    ['POST', 'replied', ['editor', 'boss']],
    ['POST', 'approve', ['boss']],
    ['POST', 'send', ['boss']],
    ['POST', 'reopen', ['boss']],
    ['POST', 'cancel', ['boss']]
  ])('%s %s is only for %s', async (method, action, allowed) => {
    for (const who of everybody) {
      const { status } = await app.request(method, `/mail-messages/${message}/${action}`, {
        token: who && tokens[who], body: method === 'POST' ? {} : undefined
      })
      // who may act gets past the door: 200, or a refusal about the state of the message
      if (who && allowed.includes(who)) expect([200, 409], `${who} ${action}`).toContain(status)
      else expect(status, `${who} ${action}`).toBe(403)
    }
  })

  it('the preview is only for readers', async () => {
    const mail = { brand: 'acme', kind: 'cold', subject: 'x', blocks: [{ blockType: 'mailHeading', text: '<b>{{contact.name}}</b>' }] }
    for (const who of everybody) {
      const token = who && tokens[who]
      const expected = who && ['viewer', 'editor', 'boss'].includes(who) ? 200 : 403
      expect((await app.request('POST', '/mails/render', { token, body: { data: mail, locale: 'en' } })).status).toBe(expected)
    }
    const { json } = await app.request('POST', '/mails/render', { token: tokens.viewer, body: { data: mail, locale: 'en' } })
    expect(json).toMatchObject({ problems: [], open: ['{{contact.name}}'] })
    // a sample in its place, escaped as a real one
    expect(json.html).toContain('&lt;b&gt;Jana Example&lt;/b&gt;')
  })

  it('images are fetched only for readers', async () => {
    for (const who of everybody) {
      const { status } = await app.request('POST', '/mails/images', { token: who && tokens[who], body: { url: 'data:,x' } })
      expect(status, who).toBe(who && ['viewer', 'editor', 'boss'].includes(who) ? 200 : 403)
    }
  })

  it('answers a broken body with 400', async () => {
    expect((await app.request('POST', `/mail-messages/${message}/test`, { token: tokens.boss, body: null })).status).toBe(400)
  })

  it('a test cannot reach a contact by changing the own address', async () => {
    const victim = await createContact(app.payload)
    const token = await app.login('users', 'sly@acme.example', { role: 'editor' })
    const { docs } = await app.payload.find({ collection: 'users', where: { email: { equals: 'sly@acme.example' } } })
    await app.payload.update({ collection: 'users', id: docs[0].id, data: { email: victim.email } })
    expect((await app.request('POST', `/mail-messages/${message}/test`, { token, body: {} })).status).toBe(403)
    expect(sent).toHaveLength(0)
  })

  it('a duplicate is a clean draft', async () => {
    const token = tokens.boss
    await writeState(app.payload, message, { status: 'sent', html: 'x', to: 'a@b.example', approvedBy: 'me', sentAt: new Date().toISOString() })
    const { json } = await app.request('POST', `/mail-messages/${message}/duplicate`, { token, body: {} })
    expect(json.doc.status).toBe('draft')
    for (const field of ['html', 'to', 'approvedBy', 'sentAt', 'followUpOf']) expect(json.doc[field], field).toBeFalsy()
  })

  it('approves and sends over HTTP', async () => {
    const path = `/mail-messages/${message}`
    const { json } = await app.request('GET', `${path}/review`, { token: tokens.boss })
    expect(await app.request('POST', `${path}/approve`, { token: tokens.boss, body: { hash: 'wrong' } })).toMatchObject({ status: 409 })
    expect(await app.request('POST', `${path}/approve`, { token: tokens.boss, body: { hash: json.hash } })).toMatchObject({ status: 200 })
    expect(await app.request('POST', `${path}/send`, { token: tokens.editor })).toMatchObject({ status: 403 })
    expect(await app.request('POST', `${path}/send`, { token: tokens.boss })).toMatchObject({ status: 200 })
    expect(sent).toHaveLength(1)
  })
})

describe('collections', () => {
  it('are closed to visitors and to users of other collections', async () => {
    for (const slug of ['mails', 'mail-contacts', 'mail-messages', 'mail-log', 'mail-suppressions', 'mail-locks']) {
      for (const who of ['nobody', 'customer', undefined] as const) {
        const token = who && tokens[who]
        expect((await app.request('GET', `/${slug}`, { token })).status, slug).toBe(403)
        expect((await app.request('POST', `/${slug}`, { token, body: {} })).status, slug).toBe(403)
      }
    }
  })

  it('do not let anybody write a state, a result or the log by hand', async () => {
    const token = tokens.boss
    const forged = { status: 'approved', html: 'x', text: 'x', subject: 'x', to: 'victim@x.example', kind: 'transactional', approvedBy: 'me' }

    const { json: before } = await app.request('GET', `/mail-messages/${message}?depth=0`, { token })
    const { json: created } = await app.request('POST', '/mail-messages', {
      token, body: { mail: before.mail?.id ?? before.mail, contact: before.contact?.id ?? before.contact, sender: 'main', ...forged }
    })
    await app.request('PATCH', `/mail-messages/${message}`, { token, body: forged })

    for (const id of [created.doc.id, message]) {
      const doc = await app.payload.findByID({ collection: 'mail-messages', id })
      expect(doc.status).toBe('draft')
      for (const field of ['html', 'text', 'subject', 'to', 'kind', 'approvedBy']) expect(doc[field], field).toBeFalsy()
    }

    for (const slug of ['mail-log', 'mail-suppressions', 'mail-locks']) {
      expect((await app.request('POST', `/${slug}`, { token, body: { sender: 'main' } })).status, slug).toBe(403)
    }
    expect((await app.request('DELETE', '/mail-log?where[id][exists]=true', { token })).status).toBe(403)
  })

  it('keep a sent message', async () => {
    await writeState(app.payload, message, { status: 'sent' })
    await app.request('DELETE', `/mail-messages/${message}`, { token: tokens.boss })
    expect((await app.payload.findByID({ collection: 'mail-messages', id: message })).status).toBe('sent')
  })

  it('let only a sender lift a suppression', async () => {
    const { id } = await app.payload.create({ collection: 'mail-suppressions', data: { emailHash: 'x', reason: 'optedOut' } })
    expect((await app.request('DELETE', `/mail-suppressions/${id}`, { token: tokens.editor })).status).toBe(403)
    expect((await app.request('DELETE', `/mail-suppressions/${id}`, { token: tokens.boss })).status).toBe(200)
  })
})
