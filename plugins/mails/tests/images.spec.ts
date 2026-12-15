import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { isPublicAddress, readImage } from '../src/send/images'
import { type App, createContact, createMail, createMessage, fakeTransport, startApp } from './app'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const COOKIE = 'payload-token=signed-in'

let own: Server
let other: Server
let origin: string
let elsewhere: string
let asked: { path: string; headers: IncomingHttpHeaders }[] = []

const listen = async (server: Server) => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

beforeAll(async () => {
  // the host: its private image opens only with the cookie of somebody who is signed in
  own = createServer(({ url: path = '', headers }, response) => {
    asked.push({ path, headers })
    if (path === '/hangs.png') return
    if (path === '/private.png' && headers.cookie !== COOKIE) return response.writeHead(403).end()
    if (path === '/login') return response.writeHead(200, { 'content-type': 'image/png' }).end('<h1>Sign in</h1>')
    if (path === '/large.png') return response.writeHead(200).end(Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]))
    if (path === '/moved.png') return response.writeHead(302, { location: '/public.png' }).end()
    if (path === '/around.png') return response.writeHead(302, { location: '/around.png' }).end()
    if (path === '/inside.png') return response.writeHead(302, { location: `${elsewhere}/secret.png` }).end()
    response.writeHead(200).end(PNG)
  })
  other = createServer(({ url: path = '', headers }, response) => {
    asked.push({ path, headers })
    response.writeHead(200).end(PNG)
  })
  origin = await listen(own)
  elsewhere = await listen(other)
})
afterAll(() => {
  for (const server of [own, other]) {
    server.closeAllConnections()
    server.close()
  }
})
beforeEach(() => {
  asked = []
})

describe('an image is read as the recipient gets it', () => {
  const read = (path: string, timeout?: number) => readImage(`${origin}${path}`, origin, timeout)

  it('without a cookie or a sign-in, also after a redirect', async () => {
    for (const path of ['/public.png', '/moved.png']) {
      expect(await read(path)).toEqual({ data: `data:image/png;base64,${PNG.toString('base64')}` })
    }
    for (const { headers } of asked) {
      expect(headers).not.toHaveProperty('cookie')
      expect(headers).not.toHaveProperty('authorization')
    }
  })

  it.each([
    ['/private.png', 'answers 403 to somebody who is not signed in'],
    ['/login', 'is not a PNG, JPEG or GIF'],
    ['/large.png', 'is larger than 3 MB'],
    ['/around.png', 'redirects without an end']
  ])('%s %s', async (path, problem) => expect(await read(path)).toEqual({ problem }))

  it('says so when the server does not answer', async () => {
    expect(await read('/hangs.png', 200)).toEqual({ problem: 'did not load within 0.2 seconds' })
  })

  it('never from inside the network of the server', async () => {
    const problem = 'is at an address that is not on the public internet'
    const named = elsewhere.replace('127.0.0.1', 'localhost')
    for (const url of [`${elsewhere}/secret.png`, `${named}/secret.png`, `${origin}/inside.png`, 'http://169.254.169.254/', 'http://[::1]/', 'http://2130706433/']) {
      expect(await readImage(url, origin), url).toEqual({ problem })
    }
    expect(asked.map(({ path }) => path)).toEqual(['/inside.png'])
    expect(await readImage('file:///etc/hosts', origin)).toEqual({ problem: 'is not a web address' })
  })

  it.each([
    ['8.8.8.8', true], ['172.15.0.1', true], ['2606:4700::1111', true],
    ['10.1.2.3', false], ['172.31.0.1', false], ['192.168.1.1', false], ['100.64.0.1', false], ['0.0.0.0', false],
    ['::', false], ['::ffff:10.0.0.1', false], ['64:ff9b::a00:1', false], ['fd00::1', false], ['fe80::1', false], ['2002:a00:1::', false],
    ['not an address', false]
  ])('%s is public: %s', (address, expected) => expect(isPublicAddress(address)).toBe(expected))
})

describe('approval', () => {
  let app: App
  let token: string
  beforeAll(async () => {
    const { transport } = fakeTransport()
    app = await startApp({
      serverURL: origin,
      senders: { main: { brand: 'acme', from: { name: 'A', email: 'a@acme.example' }, transport, dailyCap: 9, coldSpacingMinutes: 1 } }
    })
    token = await app.login('users', 'me@acme.example')
  }, 60_000)
  afterAll(() => app.stop())

  const approve = async (path: string) => {
    const blocks = [{ blockType: 'mailImage', url: `${origin}${path}`, alt: 'A chart' }]
    const mail = await createMail(app.payload, { blocks })
    const contact = await createContact(app.payload)
    const { id } = await createMessage(app.payload, { mail: mail.id, contact: contact.id })
    const { json } = await app.request('GET', `/mail-messages/${id}/review`, { token })
    const { status, text } = await app.request('POST', `/mail-messages/${id}/approve`, { token, body: { hash: json.hash } })
    return [status, text, (await app.payload.findByID({ collection: 'mail-messages', id })).status]
  }

  it('is refused for an image that only signed-in users can open', async () => {
    const reason = `The image ${origin}/private.png answers 403 to somebody who is not signed in.`
    expect(await approve('/private.png')).toEqual([422, expect.stringContaining(reason), 'draft'])
  })

  it('is given when the recipient can see the image', async () => {
    expect(await approve('/public.png')).toEqual([200, expect.anything(), 'approved'])
  })
})
