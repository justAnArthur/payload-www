import type { AddressInfo } from 'node:net'

import { type ParsedMail, simpleParser } from 'mailparser'
import { SMTPServer } from 'smtp-server'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { RecipientRejectedError } from '../src/errors'
import { resendTransport } from '../src/transports/resend'
import { smtpTransport } from '../src/transports/smtp'
import type { OutgoingMail } from '../src/types'

const mail: OutgoingMail = {
  kind: 'marketing',
  from: { name: 'Árthur "A"', email: 'arthur@acme.example' },
  to: 'jana@studio.example',
  replyTo: 'reply@acme.example',
  subject: 'Dobrý deň',
  html: '<p>Ahoj</p>',
  text: 'Ahoj',
  headers: { 'List-Unsubscribe': '<https://cms.example.com/x>' },
  idempotencyKey: 'key-1'
}

const image = { contentId: 'a@image', filename: 'image-1.png', contentType: 'image/png', content: Buffer.from('an image') }

describe('smtp', () => {
  const received: ParsedMail[] = []
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    logger: false,
    onRcptTo: ({ address }, _, done) => {
      if (address.startsWith('gone')) return done(Object.assign(new Error('5.1.1 no such user'), { responseCode: 550 }))
      if (address.startsWith('sender')) return done(Object.assign(new Error('5.1.8 bad outbound sender'), { responseCode: 550 }))
      if (address.startsWith('spam')) return done(Object.assign(new Error('5.7.1 blocked'), { responseCode: 550 }))
      return done()
    },
    onData: (stream, _, done) => {
      simpleParser(stream).then((parsed) => {
        received.push(parsed)
        done()
      }, done)
    }
  })
  let port: number

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.server.address() as AddressInfo).port
  })
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('delivers to a catcher with both versions and the headers', async () => {
    const { id } = await smtpTransport({ host: '127.0.0.1', port }).send(mail)
    expect(received).toHaveLength(1)
    const [got] = received
    expect(got.messageId).toBe(id)
    expect(got.subject).toBe('Dobrý deň')
    expect(got.from?.value).toEqual([{ name: 'Árthur "A"', address: 'arthur@acme.example' }])
    expect(got.replyTo?.text).toBe('reply@acme.example')
    expect(got.html).toContain('<p>Ahoj</p>')
    expect(got.text?.trim()).toBe('Ahoj')
    expect(got.headerLines.find(({ key }) => key === 'list-unsubscribe')?.line).toContain('<https://cms.example.com/x>')
  })

  it('carries a `data:` image as an inline attachment, and leaves a linked one alone', async () => {
    const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const linked = '<img src="https://acme.example/logo.png" alt="">'
    const { id } = await smtpTransport({ host: '127.0.0.1', port }).send({
      ...mail, html: `<img src="data:image/png;base64,${pixel}" alt="Home page">${linked}`
    })
    const got = received.find(({ messageId }) => messageId === id)
    expect(got?.attachments).toHaveLength(1)
    const [image] = got?.attachments ?? []
    expect(image).toMatchObject({ contentType: 'image/png', related: true })
    expect(image.content.toString('base64')).toBe(pixel)
    expect(got?.headerLines.find(({ key }) => key === 'content-type')?.line).toContain('multipart/alternative')
    expect(got?.html).toContain(linked)
  })

  it('sends the images of a mail with it, where the HTML shows them', async () => {
    const { id } = await smtpTransport({ host: '127.0.0.1', port }).send({ ...mail, html: '<img src="cid:a@image">', inlineImages: [image] })
    const got = received.find(({ messageId }) => messageId === id)
    expect(got?.attachments).toHaveLength(1)
    expect(got?.attachments[0]).toMatchObject({
      cid: 'a@image', contentType: 'image/png', contentDisposition: 'inline', filename: 'image-1.png', related: true, content: image.content
    })
  })

  it('tells an address that does not exist from other refusals', async () => {
    const { send } = smtpTransport({ host: '127.0.0.1', port })
    await expect(send({ ...mail, to: 'gone@studio.example' })).rejects.toBeInstanceOf(RecipientRejectedError)
    for (const to of ['spam@studio.example', 'sender@studio.example']) {
      const refusal = await send({ ...mail, to }).catch((error: unknown) => error)
      expect(refusal).toBeInstanceOf(Error)
      expect(refusal).not.toBeInstanceOf(RecipientRejectedError)
    }
  })
})

describe('resend', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('posts one mail with the key and the idempotency key', async () => {
    const fetch = vi.fn(async () => Response.json({ id: 'abc' }))
    vi.stubGlobal('fetch', fetch)
    expect(await resendTransport({ apiKey: 'k' }).send(mail)).toEqual({ id: 'abc' })

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.headers).toMatchObject({ authorization: 'Bearer k', 'idempotency-key': 'key-1' })
    expect(JSON.parse(init.body as string)).toMatchObject({
      from: '"Árthur A" <arthur@acme.example>', to: ['jana@studio.example'], reply_to: 'reply@acme.example', headers: mail.headers
    })
  })

  it('posts the copies', async () => {
    const fetch = vi.fn(async () => Response.json({ id: 'abc' }))
    vi.stubGlobal('fetch', fetch)
    await resendTransport({ apiKey: 'k' }).send({ ...mail, cc: ['robin@partner.example'], bcc: ['me@acme.example'] })
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toMatchObject({ cc: ['robin@partner.example'], bcc: ['me@acme.example'] })
  })

  it('posts the images of a mail with it', async () => {
    const fetch = vi.fn(async () => Response.json({ id: 'abc' }))
    vi.stubGlobal('fetch', fetch)
    await resendTransport({ apiKey: 'k' }).send({ ...mail, inlineImages: [image] })
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).attachments).toEqual([
      { content: image.content.toString('base64'), filename: 'image-1.png', content_type: 'image/png', content_id: 'a@image' }
    ])
  })

  it('does not post a cold mail, whatever `kinds` says', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const widened = { ...resendTransport({ apiKey: 'k' }), kinds: ['cold'] as const }
    await expect(widened.send({ ...mail, kind: 'cold' })).rejects.toThrow('does not carry cold mail')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('rejects on an error and on an answer without an id', async () => {
    const { send } = resendTransport({ apiKey: 'k' })
    vi.stubGlobal('fetch', async () => new Response('bad domain', { status: 403 }))
    await expect(send(mail)).rejects.toThrow('403: bad domain')
    vi.stubGlobal('fetch', async () => Response.json({}))
    await expect(send(mail)).rejects.toThrow('no mail id')
  })
})
