import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { resolveOptions } from '../src/options'
import { sendMessage } from '../src/send/actions'
import { writeState } from '../src/send/suppression'
import { type App, brand, createContact, createMail, createMessage, fakeTransport, SECRET, startApp } from './app'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const HASH = createHash('sha256').update(PNG).digest('hex')

/** What is at `/changing.png`; nothing when it is empty. */
let current = PNG
let asked: string[] = []
/** Runs once, before the next answer. */
let whileLoading: (() => Promise<unknown>) | undefined
const host = createServer(async ({ url: path = '' }, response) => {
  asked.push(path)
  const action = whileLoading
  whileLoading = undefined
  await action?.()
  if (path === '/changing.png') return response.writeHead(current.length > 0 ? 200 : 404).end(current)
  if (path.startsWith('/heavy.png')) return response.writeHead(200).end(Buffer.concat([PNG, Buffer.alloc(2.5 * 1024 * 1024, path)]))
  response.writeHead(200).end(PNG)
})

describe('images that travel in the mail', () => {
  let origin: string
  let app: App
  let token: string
  const main = fakeTransport(undefined, { inlineImages: true })
  const changed = Buffer.concat([PNG, Buffer.from('another one')])
  const options = () => ({
    serverURL: origin,
    inlineImages: true,
    testRecipients: ['me@acme.example'],
    senders: { main: { brand: 'acme', from: { name: 'A', email: 'a@acme.example' }, transport: main.transport, dailyCap: 99, coldSpacingMinutes: 0.0001 } }
  })
  const source = () => `${origin}/changing.png`

  beforeAll(async () => {
    await new Promise<void>((resolve) => host.listen(0, '127.0.0.1', resolve))
    origin = `http://127.0.0.1:${(host.address() as AddressInfo).port}`
    app = await startApp(options())
    token = await app.login('users', 'me@acme.example')
  }, 60_000)
  afterAll(async () => {
    host.closeAllConnections()
    host.close()
    await app.stop()
  })
  beforeEach(() => {
    current = PNG
    main.sent.length = 0
  })

  const post = (id: number | string, action: string, body: object = {}) =>
    app.request('POST', `/mail-messages/${id}/${action}`, { token, body })
  const get = (id: number | string) => app.payload.findByID({ collection: 'mail-messages', id })
  const draft = async (...paths: string[]) => {
    const blocks = paths.map((path) => ({ blockType: 'mailImage', url: `${origin}${path}`, alt: 'A chart' }))
    const mail = await createMail(app.payload, { blocks: [{ blockType: 'mailHeading', text: 'Hi' }, ...blocks] })
    const contact = await createContact(app.payload)
    return (await createMessage(app.payload, { mail: mail.id, contact: contact.id })).id
  }
  /** As the panel does: the approval names the images that it showed. */
  const approve = async (id: number | string, ...paths: string[]) => {
    const { json: { hash } } = await app.request('GET', `/mail-messages/${id}/review`, { token })
    const images: Record<string, string> = {}
    for (const path of paths) {
      const { json } = await app.request('POST', '/mails/images', { token, body: { url: `${origin}${path}` } })
      images[`${origin}${path}`] = json.hash
    }
    return post(id, 'approve', { hash, images })
  }

  it('go out as they were approved, each file once', async () => {
    const paths = ['/changing.png', '/public.png?a=1&b=2']
    const id = await draft(...paths)
    expect((await approve(id, ...paths)).status).toBe(200)
    expect((await get(id)).images).toEqual({ [source()]: HASH, [`${origin}${paths[1]}`]: HASH })
    expect((await post(id, 'send')).status).toBe(200)

    const [{ html, inlineImages }] = main.sent
    const contentId = `${HASH.slice(0, 32)}@image`
    expect(inlineImages).toEqual([{ contentId, filename: 'image-1.png', contentType: 'image/png', content: PNG }])
    expect(html.match(/<img[^>]* src="[^"]*"/g)).toHaveLength(2)
    expect(html.split(`src="cid:${contentId}"`)).toHaveLength(3)
    expect(html).not.toContain(origin.replace('http://', '') + '/changing.png')
    // the record keeps the addresses
    expect((await get(id)).html).toContain(source())
  })

  it.each([
    ['is another one', changed, 'changed since the approval'],
    ['is gone', Buffer.alloc(0), 'answers 404']
  ])('do not go out when one %s', async (_, next, reason) => {
    const id = await draft('/changing.png')
    expect((await approve(id, '/changing.png')).status).toBe(200)
    current = next
    const { status, text } = await post(id, 'send')
    expect([status, text]).toEqual([422, expect.stringContaining(reason)])
    expect(main.sent).toHaveLength(0)
    expect(await get(id)).toMatchObject({ status: 'failed', error: expect.stringContaining(reason) })
    expect((await post(id, 'reopen')).status).toBe(200)
    expect((await get(id)).images).toBeNull()
  })

  it('are refused at the approval when one is not what was shown, or nobody says what was', async () => {
    const id = await draft('/changing.png')
    const { json: { hash } } = await app.request('GET', `/mail-messages/${id}/review`, { token })
    for (const images of [undefined, null, 'x', {}, { [source()]: 'other' }]) {
      const { status, text } = await post(id, 'approve', { hash, images })
      expect([status, text]).toEqual([409, expect.stringContaining('An image changed since you saw it')])
    }
    expect((await get(id)).status).toBe('draft')
  })

  it('are refused when they are too large together', async () => {
    const paths = ['/heavy.png?1', '/heavy.png?2', '/heavy.png?3']
    const { status, text } = await approve(await draft(...paths), ...paths)
    expect([status, text]).toEqual([422, expect.stringContaining('The images have 7.5 MB together; at most 7 MB')])
  })

  it('also go with a test', async () => {
    const id = await draft('/changing.png')
    await app.payload.delete({ collection: 'mail-contacts', where: { email: { equals: 'me@acme.example' } } })
    expect((await post(id, 'test')).status).toBe(200)
    expect(main.sent[0].inlineImages).toHaveLength(1)
    current = Buffer.alloc(0)
    expect((await post(id, 'test')).status).toBe(422)
    expect(main.sent).toHaveLength(1)
  })

  it('are not loaded for a mail that has to wait', async () => {
    const id = await draft('/changing.png')
    await app.payload.update({ collection: 'mail-messages', id, data: { sendAfter: new Date(Date.now() + 60_000).toISOString() } })
    expect((await approve(id, '/changing.png')).status).toBe(200)
    asked = []
    expect((await post(id, 'send')).text).toContain('This mail is due on')
    expect(asked).toEqual([])
    expect((await get(id)).status).toBe('approved')
  })

  it('go once when two requests come at the same time', async () => {
    const id = await draft('/changing.png')
    await approve(id, '/changing.png')
    const answers = await Promise.all([post(id, 'send'), post(id, 'send')])
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    expect(main.sent).toHaveLength(1)
  })

  /** With other options than the app, as after a change of the config. */
  const sendWith = (id: number | string, change: object) =>
    sendMessage({ ...resolveOptions({ ...options(), secret: SECRET, brands: { acme: brand }, countries: { SK: { cold: ['published'] } } }, app.config as never), ...change }, app.payload, { id, actor: null })

  it('go as they were approved when the option changes after it', async () => {
    const inMail = await draft('/changing.png')
    await approve(inMail, '/changing.png')
    await sendWith(inMail, { inlineImages: false })
    expect(main.sent[0].inlineImages).toHaveLength(1)

    const linked = await draft('/changing.png')
    await approve(linked, '/changing.png')
    await writeState(app.payload, linked, { images: null })
    await sendWith(linked, { inlineImages: true })
    expect(main.sent[1].inlineImages).toBeUndefined()
    expect(main.sent[1].html).toContain(source())
  })

  it('do not go through a transport that does not send them', async () => {
    const id = await draft('/changing.png')
    await approve(id, '/changing.png')
    const { main: sender } = options().senders
    const senders = { main: { ...sender, transport: { ...sender.transport, inlineImages: false } } }
    await expect(sendWith(id, { senders })).rejects.toThrow('does not send images in a mail')
    expect(main.sent).toHaveLength(0)
  })

  it.each([
    ['with the images of another approval', {}],
    ['with links', { images: null }]
  ])('do not go when the mail is approved again %s while they load', async (_, state) => {
    const id = await draft('/changing.png')
    await approve(id, '/changing.png')
    whileLoading = () => writeState(app.payload, id, { approvedAt: new Date(Date.now() + 1000).toISOString(), ...state })
    const { status, text } = await post(id, 'send')
    expect([status, text]).toEqual([409, expect.stringContaining('The message changed')])
    expect(main.sent).toHaveLength(0)
    expect((await get(id)).status).toBe('approved')
  })

  it('cannot be changed by hand, and an approved mail can be saved as it is', async () => {
    const id = await draft('/changing.png')
    await app.payload.update({ collection: 'mail-messages', id, data: { findings: [{ title: 'x', observed: 'y', withoutSource: true }, { title: 'x', observed: 'y', sourceName: 'n', sourceUrl: 'https://a.example' }] } })
    await approve(id, '/changing.png')
    const { findings } = await get(id)
    // as a message was before the box was there
    const before = findings.map((row: object, index: number) => (index === 0 ? row : { ...row, withoutSource: undefined }))
    await app.payload.update({ collection: 'mail-messages', id, data: { images: { [source()]: 'other' }, findings: before } })
    await app.payload.db.updateOne({ collection: 'mail-messages', id, data: { findings: findings.map((row: object, index: number) => (index === 0 ? row : { ...row, withoutSource: null })) }, returning: false })
    await app.payload.update({ collection: 'mail-messages', id, data: { findings } })
    expect((await get(id)).images).toEqual({ [source()]: HASH })
    const ticked = findings.map((row: object) => ({ ...row, withoutSource: true }))
    await expect(app.payload.update({ collection: 'mail-messages', id, data: { findings: ticked } })).rejects.toThrow('findings cannot change')
  })
})
