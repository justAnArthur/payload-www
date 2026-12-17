import { createHash } from 'node:crypto'
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import { type AddressInfo, createServer as createRawServer, type Server as RawServer } from 'node:net'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { isPublicAddress, loadImages, readImage } from '../src/send/images'
import { resolveOptions } from '../src/options'
import { type App, brand, createContact, createMail, createMessage, fakeTransport, startApp } from './app'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const HASH = createHash('sha256').update(PNG).digest('hex')
const COOKIE = 'payload-token=signed-in'

let own: Server
let other: Server
let origin: string
let hanging: (() => void) | undefined
let release: (() => void) | undefined
let elsewhere: string
let asked: { path: string; headers: IncomingHttpHeaders }[] = []
/** Slow images that were open at one time, and the most there were. */
let slow = 0
let most = 0

const listen = async (server: Server | RawServer) => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

beforeAll(async () => {
  // the host: its private image opens only with the cookie of somebody who is signed in
  own = createServer(({ url: path = '', headers }, response) => {
    asked.push({ path, headers })
    if (path === '/hangs.png') {
      hanging?.()
      return
    }
    if (path === '/hangs.png?released') {
      release = () => response.end(PNG)
      hanging?.()
      return
    }
    if (path.startsWith('/slow.png')) {
      most = Math.max(most, ++slow)
      setTimeout(() => {
        slow--
        response.end(PNG)
      }, 15)
      return
    }
    if (path === '/private.png' && headers.cookie !== COOKIE) return response.writeHead(403).end()
    if (path === '/login') return response.writeHead(200, { 'content-type': 'image/png' }).end('<h1>Sign in</h1>')
    if (path === '/large.png') return response.writeHead(200).end(Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]))
    if (path === '/moved.png') return response.writeHead(302, { location: '/public.png' }).end()
    if (path === '/nowhere.png') return response.writeHead(302, { location: 'http://[' }).end()
    if (path === '/as-bob.png') return response.writeHead(302, { location: `http://bob:pw@${headers.host}/public.png` }).end()
    if (path === '/gone.png') return response.writeHead(404).end()
    if (path === '/moved-gone.png') return response.writeHead(302, { location: '/gone.png' }).end()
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
  const read = (path: string, timeout?: number) => readImage(`${origin}${path}`, origin, { timeout })

  it('without a cookie or a sign-in, also after a redirect', async () => {
    for (const path of ['/public.png', '/moved.png']) {
      expect(await read(path)).toEqual({ type: 'image/png', bytes: PNG, hash: HASH })
    }
    for (const { headers } of asked) {
      expect(headers['user-agent']).toBeTruthy()
      expect(headers).not.toHaveProperty('cookie')
      expect(headers).not.toHaveProperty('authorization')
    }
  })

  it.each([
    ['/private.png', 'answers 403 when it is asked for without a sign-in'],
    ['/login', 'is not a PNG, JPEG or GIF'],
    ['/large.png', 'is larger than 3 MB'],
    ['/around.png', 'redirects more than 3 times'],
    ['/nowhere.png', 'redirects to something that is not a link'],
    ['/gone.png', 'answers 404'],
    ['/moved-gone.png', 'redirects to an address that answers 404'],
    ['/as-bob.png', 'redirects to an address that has a user name or password in its address']
  ])('%s %s', async (path, problem) => expect(await read(path)).toEqual({ problem }))

  it('says so when the server does not answer', async () => {
    expect(await read('/hangs.png', 200)).toEqual({ problem: 'did not load within 0.2 seconds' })
  })

  it.each([
    // Node ends such a request without an error
    ['ends the request by changing the protocol', 'HTTP/1.1 101 Switching Protocols\r\nupgrade: x\r\nconnection: upgrade\r\n\r\n', 'ended the connection without an answer'],
    // without a length, the end of the connection looks like the end of the image
    ['stops in the middle', `HTTP/1.1 200 OK\r\nconnection: close\r\n\r\n${PNG.subarray(0, 30).toString('latin1')}`, 'did not load within 0.3 seconds']
  ])('says so when the server %s', async (_, answer, problem) => {
    const raw = createRawServer((socket) => {
      socket.on('error', () => undefined)
      socket.once('data', () => socket.write(answer, 'latin1'))
    })
    const address = await listen(raw)
    try {
      expect(await readImage(`${address}/a.png`, address, { timeout: 300 })).toEqual({ problem })
    } finally {
      raw.close()
    }
  })

  it('says so when the connection breaks in the middle', async () => {
    const raw = createRawServer((socket) => {
      socket.on('error', () => undefined)
      socket.once('data', () => {
        socket.write(Buffer.concat([Buffer.from('HTTP/1.1 200 OK\r\nconnection: close\r\n\r\n'), PNG.subarray(0, 30)]))
        setTimeout(() => socket.resetAndDestroy(), 30)
      })
    })
    const address = await listen(raw)
    expect(await readImage(`${address}/a.png`, address)).toEqual({ problem: 'cannot be reached' })
    raw.close()
    // the same words as for a port where nothing listens: they do not tell what is there
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(await readImage(`${address}/a.png`, address)).toEqual({ problem: 'cannot be reached' })
  })

  it.each([
    ['a length', [`content-length: ${PNG.length}\r\n\r\n`, PNG]],
    ['chunks', ['transfer-encoding: chunked\r\n\r\n', `${PNG.length.toString(16)}\r\n`, PNG, '\r\n0\r\n\r\n']]
  ])('also when something follows an image with %s', async (_, parts) => {
    const raw = createRawServer((socket) => {
      socket.on('error', () => undefined)
      socket.once('data', () => socket.end(Buffer.concat(['HTTP/1.1 200 OK\r\n', ...parts, 'stray bytes\r\n\r\n'].map((part) => Buffer.from(part)))))
    })
    const address = await listen(raw)
    expect(await readImage(`${address}/a.png`, address)).toEqual({ type: 'image/png', bytes: PNG, hash: HASH })
    raw.close()
  })

  it('no longer when nobody waits for it', async () => {
    const stop = new AbortController()
    hanging = () => stop.abort()
    expect(await readImage(`${origin}/hangs.png`, origin, { signal: stop.signal })).toEqual({
      problem: 'was not checked, because the images of the mail took too long together'
    })
    hanging = undefined
  })

  it('a few at a time, and not without end', async () => {
    const context = resolveOptions({
      secret: 'a-secret-that-is-only-used-in-these-tests', serverURL: origin, languages: ['en'], brands: { acme: brand },
      senders: { main: { brand: 'acme', from: { name: 'A', email: 'a@acme.example' }, transport: fakeTransport().transport, dailyCap: 1, coldSpacingMinutes: 1 } }
    }, {} as never)
    const many = (count: number) => Array.from({ length: count }, (_, index) => `${origin}/slow.png?${index}`)
    expect((await loadImages(context, many(20))).problems).toEqual([])
    expect(asked).toHaveLength(20)
    expect(most).toBe(4)
    expect((await loadImages(context, [`${origin}/hangs.png`], 100)).problems).toEqual([
      `The image ${origin}/hangs.png was not checked, because the images of the mail took too long together.`
    ])
    asked = asked.filter(({ path }) => path !== '/hangs.png')
    expect((await loadImages(context, many(21))).problems).toEqual(['The mail has 21 images; at most 20 are allowed.'])
    expect(asked).toHaveLength(20)
  })

  it('never from inside the network of the server', async () => {
    const problem = 'is at an address that is not on the public internet'
    expect(await readImage(`${origin}/inside.png`, origin)).toEqual({ problem: `redirects to an address that ${problem}` })
    for (const url of [`${elsewhere}/secret.png`, 'http://localhost/', 'http://168.63.129.16/', 'http://169.254.169.254/', 'http://[::1]/', 'http://2130706433/']) {
      expect(await readImage(url, origin), url).toEqual({ problem })
    }
    expect(asked.map(({ path }) => path)).toEqual(['/inside.png'])
    expect(await readImage(elsewhere.replace('127.0.0.1', 'localhost'), origin)).toEqual({ problem: 'is on a port other than 80 and 443' })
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
  const logo = { url: '', alt: 'Acme', width: 10, height: 10 }
  beforeAll(async () => {
    const { transport } = fakeTransport()
    app = await startApp({
      serverURL: origin,
      brands: { acme: brand, marked: { ...brand, logo: { ...logo, url: `${origin}/private.png` } } },
      senders: { main: { brand: ['acme', 'marked'], from: { name: 'A', email: 'a@acme.example' }, transport, dailyCap: 9, coldSpacingMinutes: 1 } }
    })
    token = await app.login('users', 'me@acme.example')
  }, 60_000)
  afterAll(() => app.stop())

  const approve = async (path: string, design: object = {}) => {
    const blocks = [{ blockType: 'mailImage', url: `${origin}${path}`, alt: 'A chart' }]
    const mail = await createMail(app.payload, { blocks, ...design })
    const contact = await createContact(app.payload)
    const { id } = await createMessage(app.payload, { mail: mail.id, contact: contact.id })
    const { json } = await app.request('GET', `/mail-messages/${id}/review`, { token })
    const { status, text } = await app.request('POST', `/mail-messages/${id}/approve`, { token, body: { hash: json.hash } })
    return [status, text, (await app.payload.findByID({ collection: 'mail-messages', id })).status]
  }

  it('is refused for an image that only signed-in users can open', async () => {
    const reason = `The image ${origin}/private.png answers 403 when it is asked for without a sign-in.`
    expect(await approve('/private.png')).toEqual([422, expect.stringContaining(reason), 'draft'])
  })

  it('is given when the recipient can see the image', async () => {
    expect(await approve('/public.png')).toEqual([200, expect.anything(), 'approved'])
  })

  it('is refused for a logo that the recipient cannot see', async () => {
    const [status, text] = await approve('/public.png', { brand: 'marked' })
    expect([status, text]).toEqual([422, expect.stringContaining('/private.png answers 403')])
  })

  it('does not hold up the other mails of the sender while an image loads', async () => {
    const asks = new Promise<void>((resolve) => {
      hanging = resolve
    })
    const slowOne = approve('/hangs.png')
    await asks
    hanging = undefined
    expect((await approve('/public.png'))[0]).toBe(200)
    own.closeAllConnections()
    expect((await slowOne)[0]).toBe(422)
  })

  it('is refused when the mail changes while its images load', async () => {
    const asks = new Promise<void>((resolve) => {
      hanging = resolve
    })
    const pending = approve('/hangs.png?released')
    await asks
    hanging = undefined
    const { docs } = await app.payload.find({ collection: 'mails', sort: '-id', limit: 1 })
    await app.payload.update({ collection: 'mails', id: docs[0].id, locale: 'en', data: { subject: 'Changed' } })
    release!()
    expect((await pending)[0]).toBe(409)
  })

  it('is dated when it is given, not when it was asked for', async () => {
    const asks = new Promise<void>((resolve) => {
      hanging = resolve
    })
    const pending = approve('/hangs.png?released')
    await asks
    hanging = undefined
    await new Promise((resolve) => setTimeout(resolve, 50))
    const released = new Date().toISOString()
    release!()
    expect((await pending)[0]).toBe(200)
    const { docs } = await app.payload.find({ collection: 'mail-messages', sort: '-id', limit: 1 })
    expect(String(docs[0].approvedAt) >= released).toBe(true)
  })
})
