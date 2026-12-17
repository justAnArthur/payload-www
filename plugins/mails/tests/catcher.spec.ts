import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { type ParsedMail, simpleParser } from 'mailparser'
import { SMTPServer } from 'smtp-server'
import { afterAll, beforeAll, expect, it } from 'vitest'

import { resolveOptions } from '../src/options'
import { approveMessage, reviewMessage, sendMessage } from '../src/send/actions'
import { smtpTransport } from '../src/transports/smtp'
import { type App, brand, createContact, createMail, createMessage, SECRET, startApp } from './app'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const images = createServer((_, response) => response.writeHead(200).end(PNG))
const received: ParsedMail[] = []
const catcher = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  logger: false,
  onData: (stream, _, done) => {
    simpleParser(stream, { skipImageLinks: true }).then((mail) => {
      received.push(mail)
      done()
    }, done)
  }
})

let app: App
beforeAll(async () => {
  await new Promise<void>((resolve) => images.listen(0, '127.0.0.1', resolve))
  await new Promise<void>((resolve) => catcher.listen(0, '127.0.0.1', resolve))
}, 60_000)
afterAll(async () => {
  images.close()
  await new Promise<void>((resolve) => catcher.close(() => resolve()))
  await app.stop()
})

it('a mail and its follow-up arrive with their image, the values and a finding without a source', async () => {
  const origin = `http://127.0.0.1:${(images.address() as AddressInfo).port}`
  const transport = smtpTransport({ host: '127.0.0.1', port: (catcher.server.address() as AddressInfo).port })
  const options = {
    secret: SECRET, serverURL: origin, inlineImages: true, brands: { acme: brand }, countries: { SK: { cold: ['referred'] } },
    senders: { main: { brand: 'acme', from: { name: 'A', email: 'a@acme.example' }, transport, dailyCap: 9, coldSpacingMinutes: 1 } }
  } as const
  app = await startApp(options)
  const context = resolveOptions(options, app.config as never)
  const src = `${origin}/home.png`
  const seen = { [src]: createHash('sha256').update(PNG).digest('hex') }
  const deliver = async (id: number | string, now: Date) => {
    const { hash, problems } = await reviewMessage(context, app.payload, id, now)
    expect(problems).toEqual([])
    await approveMessage(context, app.payload, { id, hash, seen, actor: null, now })
    await sendMessage(context, app.payload, { id, actor: null, now })
    return received.at(-1)!
  }

  const hero = { blockType: 'mailHero', url: src, alt: 'Home page', label: 'Score', score: '{{values.score}}', of: 'of 100' }
  const design = (text: string) => ({ blocks: [hero, { blockType: 'mailHeading', text }, { blockType: 'mailFindings', from: 'message' }] })
  const first = await createMail(app.payload, design('Hello'))
  const again = await createMail(app.payload, design('{{values.again}}'))
  const contact = await createContact(app.payload, { basis: 'referred', source: 'Robin Doe' })
  const { id } = await createMessage(app.payload, {
    mail: first.id, contact: contact.id, followUp: { mail: again.id, afterWorkingDays: 1 },
    values: [{ key: 'score', value: '57' }, { key: 'again', value: 'Still the same' }],
    findings: [{ title: 'Slow', observed: 'See [the test](https://acme.example/t).', withoutSource: true }]
  })

  const mails = [await deliver(id, new Date('2027-01-04T10:00:00Z'))]
  const { docs: [next] } = await app.payload.find({ collection: 'mail-messages', where: { followUpOf: { equals: id } } })
  expect(next).toMatchObject({ status: 'draft' })
  mails.push(await deliver(next.id, new Date('2027-01-06T10:00:00Z')))

  expect(received).toHaveLength(2)
  for (const mail of mails) {
    expect(mail.attachments).toHaveLength(1)
    expect(mail.attachments[0]).toMatchObject({ contentType: 'image/png', related: true, content: PNG })
    expect(mail.html).toContain(`src="cid:${mail.attachments[0].cid}"`)
    expect(mail.text).toContain('Score: 57 of 100')
    expect(mail.text).toContain('1. Slow\nSee the test (https://acme.example/t).')
  }
  expect(mails[1].text).toContain('Still the same')
  expect(mails[1].inReplyTo).toBe(mails[0].messageId)
})
