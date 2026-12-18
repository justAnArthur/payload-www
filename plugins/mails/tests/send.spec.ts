import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { RecipientRejectedError } from '../src/errors'
import { resolveOptions } from '../src/options'
import { writeState } from '../src/send/suppression'
import { approveMessage, reviewMessage, sendDue, sendMessage, sendTest } from '../src/send/actions'
import { type App, brand, createContact, createMail, createMessage, fakeTransport, ORIGIN, SECRET, startApp } from './app'

const main = fakeTransport()
const bulk = fakeTransport(['transactional', 'marketing'])
const from = { name: 'Arthur', email: 'arthur@acme.example' }
const senders = {
  main: { brand: 'acme', from, transport: main.transport, dailyCap: 3, coldSpacingMinutes: 10 },
  second: { brand: 'acme', from: { name: 'B', email: 'b@acme.example' }, transport: main.transport, dailyCap: 3, coldSpacingMinutes: 10 },
  bulk: { brand: 'acme', from, transport: bulk.transport, dailyCap: 100 }
}
const options = { secret: SECRET, serverURL: ORIGIN, brands: { acme: brand }, countries: { SK: { cold: ['published'] } }, senders } as const
const actor = { email: 'me@acme.example' }

let app: App
// each test gets its own days, so that caps and spacing of one do not reach the next
let now = new Date('2027-01-04T10:00:00Z')
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)

beforeAll(async () => {
  app = await startApp(options)
}, 60_000)
afterAll(() => app.stop())
beforeEach(async () => {
  now = new Date(now.getTime() + 28 * 24 * 60 * 60_000)
  main.sent.length = 0
  bulk.sent.length = 0
  // what an earlier test left approved would go out with the scheduled job
  await app.payload.delete({ collection: 'mail-messages', where: { status: { equals: 'approved' } } })
})

const context = () => resolveOptions(options, app.config as never)
const get = (id: number | string) => app.payload.findByID({ collection: 'mail-messages', id, depth: 0 })
const approve = async (id: number | string, at = now) => {
  const { hash, problems } = await reviewMessage(context(), app.payload, id, at)
  expect(problems).toEqual([])
  await approveMessage(context(), app.payload, { id, hash, actor, now: at })
}
const send = (id: number | string, at = now) => sendMessage(context(), app.payload, { id, actor, now: at })
const draft = async (data: Record<string, unknown> = {}, contact: Record<string, unknown> = {}) => {
  const person = await createContact(app.payload, contact)
  const mail = await createMail(app.payload)
  return { person, mail, message: await createMessage(app.payload, { mail: mail.id, contact: person.id, ...data }) }
}

describe('from draft to sent', () => {
  it('sends exactly what was approved, with identity and opt-out', async () => {
    const { person, mail, message } = await draft()
    await approve(message.id)
    await app.payload.update({ collection: 'mails', id: mail.id, locale: 'en', data: { subject: 'Changed later' } })
    await send(message.id)

    expect(main.sent).toHaveLength(1)
    const [sent] = main.sent
    expect(sent).toMatchObject({ to: person.email, from, subject: 'About studio.example' })
    expect(sent.text).toContain('Hi Jana, I looked at studio.example.')
    expect(sent.html).toContain('Hi Jana, I looked at <a href="https://studio.example"')
    for (const body of [sent.html, sent.text]) {
      expect(body).toContain('Acme Ltd, 1 Example Street, 811 01 Bratislava')
      expect(body).toContain(`${ORIGIN}/api/mail-contacts/opt-out/en/`)
    }
    expect(sent.headers['List-Unsubscribe']).toMatch(new RegExp(`^<${ORIGIN}/api/mail-contacts/opt-out/en/`))
    expect(sent.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')

    expect(await get(message.id)).toMatchObject({ status: 'sent', approvedBy: actor.email, providerId: '<1@fake>' })
    const { docs } = await app.payload.find({ collection: 'mail-log', where: { message: { equals: message.id } } })
    expect(docs).toMatchObject([{ type: 'message', outcome: 'sent', kind: 'cold', by: actor.email }])
  })

  it('does not send a draft, and does not send twice', async () => {
    const { message } = await draft()
    await expect(send(message.id)).rejects.toThrow('"draft"')
    await approve(message.id)
    await send(message.id)
    await expect(send(message.id, later(60))).rejects.toThrow('"sent"')
    expect(main.sent).toHaveLength(1)
  })

  it('sends once when two requests come at the same time', async () => {
    const { message } = await draft()
    await approve(message.id)
    main.state.delay = 50
    const results = await Promise.allSettled([send(message.id), send(message.id), send(message.id)])
    main.state.delay = undefined
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    expect(main.sent).toHaveLength(1)
  })

  it('refuses an approval of something other than what was shown', async () => {
    const { message } = await draft()
    const { hash } = await reviewMessage(context(), app.payload, message.id, now)
    await app.payload.update({ collection: 'mail-contacts', id: message.contact, data: { name: 'Petra' } })
    await expect(approveMessage(context(), app.payload, { id: message.id, hash, actor, now })).rejects.toThrow('changed since')
    await expect(approveMessage(context(), app.payload, { id: message.id, hash: undefined, actor, now })).rejects.toThrow('changed since')
    expect((await get(message.id)).status).toBe('draft')
  })

  it('refuses an approval when the sender is another one than shown', async () => {
    const { message } = await draft()
    const { hash } = await reviewMessage(context(), app.payload, message.id, now)
    await app.payload.update({ collection: 'mail-messages', id: message.id, data: { sender: 'second' } })
    await expect(approveMessage(context(), app.payload, { id: message.id, hash, actor, now })).rejects.toThrow('changed since')
  })

  it('refuses to send when the sender changed in the config since', async () => {
    const { message } = await draft()
    await approve(message.id)
    const changed = context()
    changed.senders = { ...changed.senders, main: { ...changed.senders.main, replyTo: 'other@acme.example' } }
    await expect(sendMessage(changed, app.payload, { id: message.id, actor, now })).rejects.toThrow('The sender, its blind copies or the copies changed since the approval.')
    expect(main.sent).toHaveLength(0)
  })

  it('uses an approval once, even if the state were set back', async () => {
    const { message } = await draft()
    await approve(message.id)
    await send(message.id)
    await writeState(app.payload, message.id, { status: 'approved' })
    await expect(send(message.id, later(60))).rejects.toThrow('used already')
    expect(main.sent).toHaveLength(1)
  })

  it('an edit that overlaps the send does not set the state back', async () => {
    const { message } = await draft({ values: [{ key: 'a', value: 'b' }] })
    await approve(message.id)
    const { db } = app.payload
    const write = db.updateOne
    let sending: Promise<void> | undefined
    // the edit has read "approved"; before it writes, the mail goes out
    db.updateOne = async (args) => {
      db.updateOne = write
      sending = send(message.id)
      await sending
      return write.call(db, args)
    }
    await app.payload.update({ collection: 'mail-messages', id: message.id, data: { sender: 'main' } })
    expect(sending).toBeDefined()
    expect(await get(message.id)).toMatchObject({ status: 'sent', values: [{ key: 'a', value: 'b' }] })
  })

  it('does not write to one contact from two senders at once', async () => {
    const { person, mail, message } = await draft()
    const other = await createMessage(app.payload, { mail: mail.id, contact: person.id, sender: 'second' })
    await approve(message.id)
    await approve(other.id)
    main.state.delay = 50
    const results = await Promise.allSettled([send(message.id), send(other.id)])
    main.state.delay = undefined
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    expect(main.sent).toHaveLength(1)
  })

  it('locks the content after the approval, until it is reopened', async () => {
    const { message } = await draft()
    await approve(message.id)
    const other = await createContact(app.payload)
    await expect(app.payload.update({ collection: 'mail-messages', id: message.id, data: { contact: other.id } }))
      .rejects.toThrow('Reopen it first')
  })
})

describe('missing values', () => {
  it('block the approval and the test, and are named', async () => {
    const mail = await createMail(app.payload, {
      subject: '{{findings.count}} things', blocks: [
        { blockType: 'mailHeading', text: 'For {{contact.company}}', level: 'h1' },
        { blockType: 'mailButton', label: 'See', url: '{{values.result}}' },
        { blockType: 'mailFindings', from: 'message' }
      ]
    })
    const contact = await createContact(app.payload)
    const message = await createMessage(app.payload, { mail: mail.id, contact: contact.id })

    const { problems, hash } = await reviewMessage(context(), app.payload, message.id, now)
    expect(hash).toBeUndefined()
    expect(problems).toEqual([
      'Subject: {{findings.count}} has no value.',
      'Heading (block 1): {{contact.company}} has no value.',
      'Button (block 2), URL: {{values.result}} has no value.',
      'Findings (block 3): the message has no findings.'
    ])
    await expect(approveMessage(context(), app.payload, { id: message.id, hash, actor, now })).rejects.toThrow('{{contact.company}}')
    await expect(sendTest(context(), app.payload, { id: message.id, actor, now })).rejects.toThrow('{{contact.company}}')
    expect(main.sent).toHaveLength(0)
  })

  it('do not fall back to another language', async () => {
    const { message } = await draft({}, { language: 'sk' })
    const { problems } = await reviewMessage(context(), app.payload, message.id, now)
    expect(problems).toEqual(['Subject is empty in this language.', 'Text (block 1) is empty in this language.'])
  })
})

describe('rules at the moment of sending', () => {
  it('refuses cold mail on a transport that does not carry it', async () => {
    const { message } = await draft({ sender: 'bulk' })
    const { problems } = await reviewMessage(context(), app.payload, message.id, now)
    expect(problems).toEqual(['The transport "fake" does not carry cold mail.'])
    await expect(sendTest(context(), app.payload, { id: message.id, actor, now })).rejects.toThrow('does not carry')
  })

  it.each(['DE', 'AT', 'CZ', 'FR', undefined])('refuses cold mail to %s', async (country) => {
    const { message } = await draft({}, { country })
    const { hash, problems } = await reviewMessage(context(), app.payload, message.id, now)
    expect(hash).toBeUndefined()
    expect(problems).toHaveLength(1)
    await expect(approveMessage(context(), app.payload, { id: message.id, hash, actor, now })).rejects.toThrow('blocked')
  })

  it('refuses when the address changed after the approval', async () => {
    const { person, message } = await draft()
    await approve(message.id)
    await app.payload.update({ collection: 'mail-contacts', id: person.id, data: { email: 'else@studio.example' } })
    await expect(send(message.id)).rejects.toThrow('changed since the approval')
    expect(await get(message.id)).toMatchObject({ status: 'failed' })
    expect(main.sent).toHaveLength(0)
  })

  it('refuses a suppressed address even when the contact still says active', async () => {
    const { person, message } = await draft()
    await approve(message.id)
    const { hashEmail } = await import('../src/token')
    await app.payload.create({ collection: 'mail-suppressions', data: { emailHash: hashEmail(SECRET, person.email), reason: 'optedOut' } })
    await expect(send(message.id)).rejects.toThrow('suppression list')
    expect(main.sent).toHaveLength(0)
  })

  it('keeps the spacing between cold mails and the cap per sender', async () => {
    const ids = []
    for (let index = 0; index < 4; index++) {
      const { message } = await draft()
      await approve(message.id)
      ids.push(message.id)
    }
    await send(ids[0])
    await expect(send(ids[1], later(9))).rejects.toThrow('may go at')
    expect((await get(ids[1])).status).toBe('approved')
    await send(ids[1], later(10))
    await send(ids[2], later(20))
    await expect(send(ids[3], later(60))).rejects.toThrow('cap of 3')
    await send(ids[3], later(24 * 60 + 1))
    expect(main.sent).toHaveLength(4)
  })

  it('writes one cold mail to an address, also when the contact was deleted and added again', async () => {
    const { person, mail, message } = await draft()
    await approve(message.id)
    await send(message.id)
    await app.payload.delete({ collection: 'mail-contacts', id: person.id })
    const again = await createContact(app.payload, { email: person.email })
    const second = await createMessage(app.payload, { mail: mail.id, contact: again.id })
    expect((await reviewMessage(context(), app.payload, second.id, later(60))).problems)
      .toEqual(['The contact already got a cold mail in the last 90 days.'])
  })

  it('keeps the error of a failed send, and takes a bounced address off', async () => {
    const first = await draft()
    await approve(first.message.id)
    main.state.fail = new Error('connection lost')
    await expect(send(first.message.id)).rejects.toThrow('connection lost')
    expect(await get(first.message.id)).toMatchObject({ status: 'failed', error: 'connection lost' })

    const second = await draft()
    await approve(second.message.id)
    main.state.fail = new RecipientRejectedError('550 5.1.1 no such user')
    await expect(send(second.message.id, later(20))).rejects.toThrow('5.1.1')
    expect((await app.payload.findByID({ collection: 'mail-contacts', id: second.person.id })).status).toBe('bounced')
  })
})

describe('follow-up', () => {
  const withFollowUp = async () => {
    const followUp = await createMail(app.payload, { subject: 'Again: {{contact.site}}' })
    const { person, message } = await draft({
      followUp: { mail: followUp.id, afterWorkingDays: 5 }, values: [{ key: 'a', value: 'b' }]
    })
    await approve(message.id)
    await send(message.id)
    const { docs } = await app.payload.find({
      collection: 'mail-messages', where: { followUpOf: { equals: message.id } }, depth: 0
    })
    expect(docs).toHaveLength(1)
    return { person, message, next: docs[0] }
  }

  it('is a draft that needs its own approval and waits five working days', async () => {
    const { next } = await withFollowUp()
    expect(next).toMatchObject({ status: 'draft', values: [{ key: 'a', value: 'b' }] })
    const due = new Date(now.getTime() + 7 * 24 * 60 * 60_000)
    expect(next.sendAfter).toBe(due.toISOString())

    await approve(next.id)
    await expect(send(next.id, later(60))).rejects.toThrow('is due on')
    await send(next.id, due)
    expect(main.sent[1]).toMatchObject({ subject: 'Again: studio.example', headers: { 'In-Reply-To': '<1@fake>' } })
    const { totalDocs } = await app.payload.count({ collection: 'mail-messages', where: { followUpOf: { equals: next.id } } })
    expect(totalDocs).toBe(0)
  })

  it('cannot have a follow-up of its own', async () => {
    const { next } = await withFollowUp()
    await expect(app.payload.update({ collection: 'mail-messages', id: next.id, data: { followUp: { mail: next.mail } } }))
      .rejects.toThrow('cannot have a follow-up')
  })

  it('is cancelled by a reply', async () => {
    const { message, next } = await withFollowUp()
    await approve(next.id)
    const { markReplied, reopenMessage } = await import('../src/send/actions')
    await markReplied(app.payload, message.id, now)
    expect(await get(next.id)).toMatchObject({ status: 'cancelled', error: 'The contact replied.' })

    await reopenMessage(app.payload, next.id)
    expect((await reviewMessage(context(), app.payload, next.id, now)).problems).toContain('The contact replied to the first mail.')
  })

  it('is cancelled by an opt-out', async () => {
    const { person, next } = await withFollowUp()
    await approve(next.id)
    await app.payload.update({ collection: 'mail-contacts', id: person.id, data: { status: 'optedOut' } })
    expect(await get(next.id)).toMatchObject({ status: 'cancelled', error: 'The contact opted out.' })
  })
})

describe('test send', () => {
  it('goes to the person who sends it, with an opt-out link that does nothing', async () => {
    const { person, message } = await draft()
    await sendTest(context(), app.payload, { id: message.id, actor, now })
    expect(main.sent).toMatchObject([{ to: actor.email, subject: '[Test] About studio.example' }])

    const path = main.sent[0].headers['List-Unsubscribe'].slice(1, -1).replace(`${ORIGIN}/api`, '')
    expect((await app.request('POST', path)).text).toContain('test mail')
    expect((await app.payload.findByID({ collection: 'mail-contacts', id: person.id })).status).toBe('active')
  })

  it('cannot be used to write to somebody else', async () => {
    const { person, message } = await draft()
    await expect(sendTest(context(), app.payload, { id: message.id, actor, now, to: person.email })).rejects.toThrow('your own address')
    expect(main.sent).toHaveLength(0)
  })
})

describe('the scheduled job', () => {
  it('sends what is approved and due, one cold mail at a time, and never a draft', async () => {
    const waiting = await draft()
    const first = await draft()
    const second = await draft()
    await approve(first.message.id)
    await approve(second.message.id, later(1))

    expect(await sendDue(context(), app.payload, later(2))).toMatchObject({ sent: 1, failed: 0 })
    expect((await get(first.message.id)).status).toBe('sent')
    expect((await get(second.message.id)).status).toBe('approved')
    await sendDue(context(), app.payload, later(12))
    expect((await get(second.message.id)).status).toBe('sent')
    expect((await get(waiting.message.id)).status).toBe('draft')
  })
})

describe('a contact or a config that changed', () => {
  it('a message of a removed sender fails and does not stop the others', async () => {
    const orphan = await draft({ sender: 'second' })
    const good = await draft()
    await approve(orphan.message.id)
    await approve(good.message.id, later(1))
    const without = context()
    without.senders = { main: without.senders.main }
    expect(await sendDue(without, app.payload, later(2))).toEqual({ sent: 1, failed: 1, waiting: 0 })
    expect(await get(orphan.message.id)).toMatchObject({ status: 'failed', error: expect.stringContaining('"second"') })
  })

  it('a bounced contact can get a corrected address', async () => {
    const { person } = await draft()
    const edit = (data: object) => app.payload.update({ collection: 'mail-contacts', id: person.id, data })
    await edit({ status: 'bounced' })
    await expect(edit({ status: 'active' })).rejects.toThrow('opted out or bounced before')
    await edit({ email: 'right@studio.example' })
    expect((await edit({ status: 'active' })).status).toBe('active')
  })
})

describe('opt-out', () => {
  const linkOf = async () => {
    const { person, message } = await draft()
    await approve(message.id)
    await send(message.id)
    const link = main.sent[0].headers['List-Unsubscribe'].slice(1, -1)
    return { person, path: link.replace(`${ORIGIN}/api`, '') }
  }
  const statusOf = async (id: number | string) => (await app.payload.findByID({ collection: 'mail-contacts', id })).status

  it('needs a click, then holds', async () => {
    const { person, path } = await linkOf()
    expect((await app.request('GET', path)).text).toContain('<form method="post">')
    expect(await statusOf(person.id)).toBe('active')

    expect(await app.request('POST', path)).toMatchObject({ status: 200 })
    expect(await statusOf(person.id)).toBe('optedOut')
    await expect(app.payload.update({ collection: 'mail-contacts', id: person.id, data: { status: 'active' } }))
      .rejects.toThrow('opted out or bounced before')
    expect(await app.request('POST', path)).toMatchObject({ status: 200 })
  })

  it('works after the contact was deleted, and stops the address from being added again', async () => {
    const { person, path } = await linkOf()
    await app.payload.delete({ collection: 'mail-contacts', id: person.id })
    expect(await app.request('POST', path)).toMatchObject({ status: 200 })
    await expect(createContact(app.payload, { email: person.email.toUpperCase() })).rejects.toThrow('opted out or bounced before')
  })

  it('holds for the person, also when the address changed or the contact would not pass validation', async () => {
    const { person, path } = await linkOf()
    await app.payload.update({ collection: 'mail-contacts', id: person.id, data: { email: `new-${person.email}` } })
    await app.payload.db.updateOne({ collection: 'mail-contacts', id: person.id, data: { source: '' } })
    expect(await app.request('POST', path)).toMatchObject({ status: 200 })
    expect(await statusOf(person.id)).toBe('optedOut')
    for (const email of [person.email, `new-${person.email}`]) {
      await expect(createContact(app.payload, { email, name: 'x' })).rejects.toThrow()
    }
  })

  it('refuses a token that was changed', async () => {
    const { person, path } = await linkOf()
    expect(await app.request('POST', `${path}x`)).toMatchObject({ status: 400 })
    expect(await app.request('POST', '/mail-contacts/opt-out/en/1')).toMatchObject({ status: 400 })
    expect(await statusOf(person.id)).toBe('active')
  })
})

it('keeps a hero and a finding without a source, and gives the finding to the follow-up', async () => {
  const hero = { blockType: 'mailHero', url: 'https://acme.example/a.png', alt: 'x' }
  const blocks = [{ ...hero, label: 'Score', score: '{{values.score}}', of: 'of 100' }, { blockType: 'mailFindings', from: 'message' }]
  const mail = await createMail(app.payload, { blocks })
  expect(mail.blocks[0]).toMatchObject({ hasScore: true, max: 100 })
  expect((await createMail(app.payload, { blocks: [{ ...hero, hasScore: false }] })).blocks[0].score).toBeFalsy()
  await expect(createMail(app.payload, { blocks: [hero] })).rejects.toThrow('Label')

  const finding = { title: 'x', observed: 'See [it](https://studio.example/a).' }
  const data = { values: [{ key: 'score', value: '57' }], followUp: { mail: mail.id } }
  await expect(draft({ findings: [finding] })).rejects.toThrow('Source')
  const { message } = await draft({ ...data, mail: mail.id, findings: [{ ...finding, withoutSource: true }] })
  const { hash, problems, text } = await reviewMessage(context(), app.payload, message.id, now)
  expect(problems).toEqual([])
  expect(text).toContain('Score: 57 of 100\n\n1. x\nSee it (https://studio.example/a).')

  // written by hand, since the approval would look for the image on the internet
  expect(hash).toBeTruthy()
  const { html, to, subject, kind, brand: key, language } = { ...(await reviewMessage(context(), app.payload, message.id, now)), brand: 'acme', language: 'en' }
  await writeState(app.payload, message.id, { status: 'approved', html, text, to, subject, kind, brand: key, language, approvedHash: hash, approvedAt: now.toISOString() })
  await send(message.id)
  const { docs: [next] } = await app.payload.find({ collection: 'mail-messages', where: { followUpOf: { equals: message.id } }, depth: 0 })
  expect(next.findings).toMatchObject([{ ...finding, withoutSource: true }])
})

it('a recommended contact names who recommended them', async () => {
  await expect(createContact(app.payload, { basis: 'referred', source: ' ' })).rejects.toThrow('Where the contact was found')
  expect((await createContact(app.payload, { basis: 'referred', source: 'Robin Doe, by phone' })).basis).toBe('referred')
})
