import { createHash } from 'node:crypto'
import type { AddressInfo } from 'node:net'

import { simpleParser } from 'mailparser'
import { SMTPServer } from 'smtp-server'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { resolveOptions } from '../src/options'
import { approveMessage, reviewMessage, sendMessage, sendTest } from '../src/send/actions'
import { suppress } from '../src/send/suppression'
import { hashContent, hashEmail } from '../src/token'
import { smtpTransport } from '../src/transports/smtp'
import { type App, brand, createContact, createMail, createMessage, SECRET, startApp } from './app'

/** What arrived: the parsed mail, and whom the server was told to give it to. */
type Received = { headers: string; rcpt: string[]; text: string; html: string }
const received: Received[] = []
const catcher = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  logger: false,
  onRcptTo: ({ address }, _, done) => {
    if (address.startsWith('gone')) return done(Object.assign(new Error('5.1.1 no such user'), { responseCode: 550 }))
    if (address.startsWith('full')) return done(Object.assign(new Error('5.2.2 mailbox full'), { responseCode: 552 }))
    if (address.startsWith('policy')) return done(Object.assign(new Error('5.7.1 not accepted here'), { responseCode: 550 }))
    if (address.startsWith('later')) return done(Object.assign(new Error('4.7.1 try again later'), { responseCode: 450 }))
    return done()
  },
  onData: (stream, session, done) => {
    const chunks: Buffer[] = []
    stream.on('data', (chunk: Buffer) => chunks.push(chunk))
    stream.on('end', async () => {
      const raw = Buffer.concat(chunks)
      const mail = await simpleParser(raw)
      received.push({
        headers: raw.toString().split('\r\n\r\n')[0], rcpt: session.envelope.rcptTo.map(({ address }) => address),
        text: mail.text ?? '', html: String(mail.html)
      })
      done()
    })
  }
})

const ME = 'me@acme.example'
const REFERRER = 'robin@partner.example'
let app: App
let options: Parameters<typeof startApp>[0] & Parameters<typeof resolveOptions>[0]
let now = new Date('2027-01-04T10:00:00Z')

beforeAll(async () => {
  await new Promise<void>((resolve) => catcher.listen(0, '127.0.0.1', resolve))
  const transport = smtpTransport({ host: '127.0.0.1', port: (catcher.server.address() as AddressInfo).port })
  options = {
    secret: SECRET, serverURL: 'https://cms.example.com', brands: { acme: brand }, countries: { SK: { cold: ['published'] } },
    testRecipients: ['tester@acme.example'],
    senders: { main: { brand: 'acme', from: { name: 'Robin', email: 'robin@acme.example' }, bcc: [ME], transport, dailyCap: 50, coldSpacingMinutes: 1 } }
  }
  app = await startApp(options)
}, 60_000)
afterAll(async () => {
  await new Promise<void>((resolve) => catcher.close(() => resolve()))
  await app.stop()
})
beforeEach(() => {
  received.length = 0
  now = new Date(now.getTime() + 100 * 24 * 60 * 60_000)
})

const context = (change: object = {}) => ({ ...resolveOptions(options, app.config as never), ...change })
const draft = async (cc: string[] = [REFERRER], data: object = {}) => {
  const contact = await createContact(app.payload)
  const mail = await createMail(app.payload)
  return createMessage(app.payload, { mail: mail.id, contact: contact.id, cc: cc.map((email) => ({ email })), ...data })
}
const approve = async (id: number | string, change: object = {}) => {
  const { hash, problems } = await reviewMessage(context(change), app.payload, id, now)
  expect(problems).toEqual([])
  await approveMessage(context(change), app.payload, { id, hash, actor: null, now })
}
const send = (id: number | string, change: object = {}) => sendMessage(context(change), app.payload, { id, actor: null, now })
const get = (id: number | string) => app.payload.findByID({ collection: 'mail-messages', id, depth: 0 })

describe('copies', () => {
  it('go to the copy openly and to the sender blindly, and the review says so', async () => {
    const message = await draft()
    const review = await reviewMessage(context(), app.payload, message.id, now)
    expect(review).toMatchObject({ cc: [REFERRER], bcc: [ME], problems: [] })
    await approve(message.id)
    await send(message.id)

    const [mail] = received
    const { email } = await app.payload.findByID({ collection: 'mail-contacts', id: message.contact as number })
    expect(mail.rcpt.sort()).toEqual([email, ME, REFERRER].sort())
    expect(mail.headers).toMatch(/^Cc: robin@partner\.example$/m)
    expect(mail.headers).not.toMatch(/^Bcc:/im)
    expect(mail.headers).not.toContain(ME)
    // a button in the mail program of the copy would take the contact off
    expect(mail.headers).not.toMatch(/^List-Unsubscribe/im)
    expect(mail.headers).toMatch(/^Cc: /m)
    expect(mail.text).toContain('The link is for the recipient, not for those in copy.')

    const { totalDocs } = await app.payload.count({ collection: 'mail-log', where: { message: { equals: message.id } } })
    expect(totalDocs).toBe(1)
  })

  it('take the one-click opt-out away also when the only copy is blind, and say nothing of it', async () => {
    const message = await draft([])
    await approve(message.id)
    await send(message.id)
    expect(received[0].headers).not.toMatch(/^List-Unsubscribe/im)
    expect(received[0].text).not.toContain('those in copy')
    expect(received[0].rcpt).toHaveLength(2)
  })

  it('keep the opt-out headers when there is none', async () => {
    const { main } = options.senders
    const none = { senders: { main: { ...main, bcc: undefined } } }
    const message = await draft([])
    await approve(message.id, none)
    await send(message.id, none)
    expect(received[0].headers).toMatch(/^List-Unsubscribe:/m)
    expect(received[0].rcpt).toHaveLength(1)
  })

  it('at most five', async () => {
    const many = Array.from({ length: 6 }, (_, index) => `copy${index}@partner.example`)
    await expect(draft(many)).rejects.toMatchObject({ data: { errors: [{ message: 'At most 5 addresses.' }] } })
  })

  it('in another order in the config, the approval still counts', async () => {
    const { main } = options.senders
    const two = (bcc: string[]) => ({ senders: { main: { ...main, bcc } } })
    const message = await draft()
    await approve(message.id, two([ME, 'Other@acme.example']))
    await send(message.id, two(['other@acme.example', ME]))
    expect(received).toHaveLength(1)
  })

  it('stop the mail when the transport does not send them', async () => {
    const { main } = options.senders
    const without = { senders: { main: { ...main, transport: { ...main.transport, copies: false } } } }
    const message = await draft()
    await approve(message.id)
    expect((await reviewMessage(context(without), app.payload, message.id, now)).problems).toBeDefined()
    await expect(send(message.id, without)).rejects.toThrow('does not send copies')
    expect(received).toHaveLength(0)
  })

  it('cannot change once approved, and a new blind copy in the config stops the send', async () => {
    const message = await draft()
    await approve(message.id)
    await expect(app.payload.update({ collection: 'mail-messages', id: message.id, data: { cc: [{ email: 'other@partner.example' }] } }))
      .rejects.toThrow('cc cannot change')
    const { main } = options.senders
    await expect(send(message.id, { senders: { main: { ...main, bcc: ['other@acme.example'] } } })).rejects.toThrow('changed since the approval')
    expect(received).toHaveLength(0)
  })

  it.each([
    ['a copy', () => REFERRER, 'The copy to robin@partner.example is on the suppression list.'],
    ['a blind copy', () => ME, 'The blind copy to me@acme.example is on the suppression list.']
  ])('are not dropped when %s is suppressed: the mail does not go', async (_, address, problem) => {
    const message = await draft()
    await approve(message.id)
    const { docs: [row] } = await app.payload.find({ collection: 'mail-suppressions', where: { emailHash: { equals: hashEmail(SECRET, address()) } } })
    if (!row) await suppress(app.payload, hashEmail(SECRET, address()), 'optedOut')
    expect((await reviewMessage(context(), app.payload, (await draft()).id, now)).problems).toContain(problem)
    await expect(send(message.id)).rejects.toThrow(problem)
    expect(await get(message.id)).toMatchObject({ status: 'failed' })
    await app.payload.delete({ collection: 'mail-suppressions', where: { emailHash: { equals: hashEmail(SECRET, address()) } } })
  })

  it('never go to the contact itself, or to one address twice', async () => {
    const contact = await createContact(app.payload)
    const mail = await createMail(app.payload)
    const message = await createMessage(app.payload, { mail: mail.id, contact: contact.id, cc: [{ email: contact.email.toUpperCase() }] })
    expect((await reviewMessage(context(), app.payload, message.id, now)).problems).toEqual([`The copy goes to ${contact.email}, the contact itself.`])
    await expect(draft([REFERRER, 'Robin@partner.example'])).rejects.toMatchObject({ data: { errors: [{ message: 'robin@partner.example is there twice.' }] } })
  })

  it('go with the follow-up, in its thread', async () => {
    const followUp = await createMail(app.payload, { subject: 'Again' })
    const message = await draft([REFERRER], { followUp: { mail: followUp.id, afterWorkingDays: 1 } })
    await approve(message.id)
    await send(message.id)
    const { docs: [next] } = await app.payload.find({ collection: 'mail-messages', where: { followUpOf: { equals: message.id } }, depth: 0 })
    expect(next.cc).toMatchObject([{ email: REFERRER }])
    now = new Date(now.getTime() + 3 * 24 * 60 * 60_000)
    await approve(next.id)
    await send(next.id)
    expect(received[1].rcpt).toContain(REFERRER)
    expect(received[1].headers).toMatch(/^In-Reply-To: /m)
  })

  it('do not go with a test', async () => {
    const message = await draft()
    await sendTest(context(), app.payload, { id: message.id, to: 'tester@acme.example', actor: null, now })
    expect(received[0].rcpt).toEqual(['tester@acme.example'])
    expect(received[0].headers).not.toMatch(/^Cc:/m)
  })

  it('a refused copy is kept with the attempt; a refused contact fails the mail and is marked', async () => {
    const lost = await draft(['gone@partner.example'])
    await approve(lost.id)
    await send(lost.id)
    expect(await get(lost.id)).toMatchObject({ status: 'sent' })
    const { docs: [entry] } = await app.payload.find({ collection: 'mail-log', where: { message: { equals: lost.id } } })
    expect(entry).toMatchObject({ outcome: 'sent', error: 'The server refused the copy to gone@partner.example.' })

    const contact = await createContact(app.payload, { email: 'gone-contact@studio.example' })
    const mail = await createMail(app.payload)
    const refused = await createMessage(app.payload, { mail: mail.id, contact: contact.id, cc: [{ email: REFERRER }] })
    now = new Date(now.getTime() + 60 * 60_000)
    await approve(refused.id)
    await expect(send(refused.id)).rejects.toThrow('The server refused gone-contact@studio.example (550 5.1.1 no such user). The copies went out.')
    expect(await get(refused.id)).toMatchObject({ status: 'failed' })
    expect((await app.payload.findByID({ collection: 'mail-contacts', id: contact.id })).status).toBe('bounced')
  })

  it.each([
    ['refused for a policy, with a copy that is gone', 'policy@studio.example', 'gone@partner.example', 'active'],
    ['gone, with a copy refused for a policy', 'gone-too@studio.example', 'policy@partner.example', 'bounced']
  ])('when everybody is refused, the contact is judged by its own answer: %s', async (_, email, copy, status) => {
    const { main } = options.senders
    const alone = { senders: { main: { ...main, bcc: undefined } } }
    const contact = await createContact(app.payload, { email })
    const mail = await createMail(app.payload)
    const message = await createMessage(app.payload, { mail: mail.id, contact: contact.id, cc: [{ email: copy }] })
    await approve(message.id, alone)
    await expect(send(message.id, alone)).rejects.toThrow()
    expect(await get(message.id)).toMatchObject({ status: 'failed' })
    expect((await app.payload.findByID({ collection: 'mail-contacts', id: contact.id })).status).toBe(status)
  })

  it('a test needs no transport that sends copies', async () => {
    const { main } = options.senders
    const without = { senders: { main: { ...main, bcc: undefined, transport: { ...main.transport, copies: false } } } }
    const message = await draft()
    await sendTest(context(without), app.payload, { id: message.id, to: 'tester@acme.example', actor: null, now })
    expect(received[0].rcpt).toEqual(['tester@acme.example'])
  })

  it.each(['full', 'later'])('a contact refused for now, %s, fails the mail but is not marked as bounced', async (box) => {
    const contact = await createContact(app.payload, { email: `${box}@studio.example` })
    const mail = await createMail(app.payload)
    const message = await createMessage(app.payload, { mail: mail.id, contact: contact.id, cc: [{ email: REFERRER }] })
    await approve(message.id)
    await expect(send(message.id)).rejects.toThrow(`The server refused ${box}@studio.example`)
    expect(await get(message.id)).toMatchObject({ status: 'failed', error: expect.stringContaining('The copies went out.') })
    expect((await app.payload.findByID({ collection: 'mail-contacts', id: contact.id })).status).toBe('active')
  })
})

it('an approval without copies is the same as in the version before', () => {
  const mail = { kind: 'cold' as const, to: 'a@b.example', subject: 's', html: 'h', text: 't' }
  const sender = { from: { name: 'R', email: 'r@acme.example' }, replyTo: undefined }
  const before = createHash('sha256').update(JSON.stringify(['cold', 'R', 'r@acme.example', undefined, 'a@b.example', 's', 'h', 't'])).digest('base64url')
  expect(hashContent({ ...mail, sender })).toBe(before)
  expect(hashContent({ ...mail, sender: { ...sender, bcc: [] }, cc: [] })).toBe(before)
  expect(hashContent({ ...mail, sender: { ...sender, bcc: [ME] } })).not.toBe(before)
  expect(hashContent({ ...mail, sender, cc: [REFERRER] })).not.toBe(before)
})
