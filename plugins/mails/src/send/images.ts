import { createHash } from 'node:crypto'
import { lookup } from 'node:dns'
import { type IncomingMessage, request as requestHttp } from 'node:http'
import { request as requestHttps } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'

import { IMAGES_AT_ONCE, MAX_IMAGES } from '../constants'
import type { MailsContext } from '../options'

/** As `data:` it stays below what serverless hosts let through in one answer (4.5 MB). */
const MAX_BYTES = 3 * 1024 * 1024
const MAX_REDIRECTS = 3
const TIMEOUT = 10_000
/** For all images of an approval, so that it ends before a proxy or a serverless host ends it. */
const APPROVAL_TIMEOUT = 30_000

export type ReadImage = {
  type: string
  bytes: Buffer
  /** A fingerprint of the bytes. */
  hash: string
}
/** The image, or what is wrong with it, to be read after the address. */
export type ImageResult = ReadImage | { problem: string }

export const toDataUrl = ({ type, bytes }: ReadImage) => `data:${type};base64,${bytes.toString('base64')}`

class ImageProblem extends Error {}

/** An answer, and the fault of its connection, which Node does not always report on the answer itself. */
type Answer = { response: IncomingMessage; fault: () => Error | undefined }

const PRIVATE_V4: [string, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  // Azure's service for its own machines
  ['168.63.129.16', 32],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
]
const privateV4 = new BlockList()
for (const [net, prefix] of PRIVATE_V4) privateV4.addSubnet(net, prefix, 'ipv4')

const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')
// inside of it, but for documentation, or a wrapped IPv4 address that may be a private one
const specialV6 = new BlockList()
for (const [net, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  specialV6.addSubnet(net, prefix, 'ipv6')
}

export const isPublicAddress = (address: string): boolean => {
  if (isIP(address) === 4) return !privateV4.check(address, 'ipv4')
  return isIP(address) === 6 && globalV6.check(address, 'ipv6') && !specialV6.check(address, 'ipv6')
}

const notPublic = () => new ImageProblem('is at an address that is not on the public internet')

/** Checks the very addresses the connection then uses, so a name cannot answer differently the second time. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0)
    if (addresses.length === 0 || !addresses.every(({ address }) => isPublicAddress(address))) return callback(notPublic(), '', 0)
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0].address, addresses[0].family)
  })
}

const open = (url: URL, ownOrigin: string, signal: AbortSignal) =>
  new Promise<Answer>((resolve, reject) => {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ImageProblem('is not a web address')
    // the host's own pages may be on this machine, or behind a name that only resolves inside
    const own = url.origin === ownOrigin
    const literal = url.hostname.replace(/^\[|\]$/g, '')
    if (!own && isIP(literal) && !isPublicAddress(literal)) throw notPublic()
    // `URL` leaves out the port that belongs to the protocol
    if (!own && url.port && url.port !== '80' && url.port !== '443') throw new ImageProblem('is on a port other than 80 and 443')
    if (url.username || url.password) throw new ImageProblem('has a user name or password in its address')

    let broken: Error | undefined
    const request = url.protocol === 'https:' ? requestHttps : requestHttp
    // a request of its own, with no cookie and no sign-in: what it gets is what the recipient gets
    request(url, {
      agent: false,
      // some hosts refuse a request that does not say what it comes from
      headers: { accept: 'image/png, image/jpeg, image/gif', 'user-agent': 'Mozilla/5.0 (compatible; payload-plugin-mails)' },
      lookup: own ? undefined : publicLookup,
      signal
    }, (response) => resolve({ response, fault: () => broken }))
      .on('error', (error) => {
        broken = error
        reject(error)
      })
      // e.g. after "101 Switching Protocols", which Node ends without an error
      .on('close', () => reject(new ImageProblem('ended the connection without an answer')))
      .end()
  })

const follow = async (start: URL, ownOrigin: string, signal: AbortSignal): Promise<Answer> => {
  let url = start
  for (let left = MAX_REDIRECTS; ; left--) {
    try {
      const answer = await open(url, ownOrigin, signal)
      const { statusCode = 0, headers: { location } } = answer.response
      if (statusCode === 200) return answer
      answer.response.destroy()
      if (statusCode === 401 || statusCode === 403) {
        throw new ImageProblem(`answers ${statusCode} when it is asked for without a sign-in`)
      }
      if (statusCode < 300 || statusCode > 399 || !location) throw new ImageProblem(`answers ${statusCode}`)
      if (!URL.canParse(location, url.href)) throw new ImageProblem('redirects to something that is not a link')
      if (left === 0) throw new ImageProblem(`redirects more than ${MAX_REDIRECTS} times`)
      url = new URL(location, url)
    } catch (error) {
      // the problem is of another address than the one in the mail
      if (error instanceof ImageProblem && url !== start && !error.message.startsWith('redirects')) throw new ImageProblem(`redirects to an address that ${error.message}`)
      throw error
    }
  }
}

/** By its first bytes, since stores often send a general type. */
const typeOf = (bytes: Buffer) => {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png'
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg'
  if (/^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('latin1'))) return 'image/gif'
  return undefined
}

/**
 * Fetches an image as the recipient's mail program will: signed out, from the internet. Only the host's own origin
 * may be at a private address, so that a mail cannot be used to look into the network of the server.
 */
export const readImage = async (
  src: string,
  ownOrigin: string,
  { timeout = TIMEOUT, signal: outer }: { timeout?: number; signal?: AbortSignal } = {}
): Promise<ImageResult> => {
  if (!URL.canParse(src)) return { problem: 'is not a full link' }
  const limit = AbortSignal.timeout(timeout)
  const signal = outer ? AbortSignal.any([limit, outer]) : limit
  try {
    const { response, fault } = await follow(new URL(src), ownOrigin, signal)
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of response as AsyncIterable<Buffer>) {
      size += chunk.length
      // leaving the loop ends the connection
      if (size > MAX_BYTES) throw new ImageProblem(`is larger than ${MAX_BYTES / 1024 / 1024} MB`)
      chunks.push(chunk)
    }
    // without a length the end of the connection is the end of the image, also when the time limit or a fault ended
    // it. With one, Node has checked that it is whole, and what comes after it does not matter
    const { headers } = response
    const broken = headers['content-length'] || headers['transfer-encoding'] ? undefined : fault()
    if (broken) throw broken
    const bytes = Buffer.concat(chunks)
    const type = typeOf(bytes)
    return type ? { type, bytes, hash: createHash('sha256').update(bytes).digest('hex') } : { problem: 'is not a PNG, JPEG or GIF' }
  } catch (error) {
    if (limit.aborted) return { problem: `did not load within ${timeout / 1000} seconds` }
    if (error instanceof ImageProblem) return { problem: error.message }
    if (signal.aborted) return { problem: 'was not checked, because the images of the mail took too long together' }
    // not why: that would tell what listens on a server
    return { problem: 'cannot be reached' }
  }
}

export const describeImage = (src: string, problem: string) => `The image ${src} ${problem}.`

/** The images of a mail by address, and what is wrong with the others. It can take a while, so hold no lock meanwhile. */
export const loadImages = async (
  { serverURL }: MailsContext,
  sources: string[],
  timeout = APPROVAL_TIMEOUT
): Promise<{ images: Map<string, ReadImage>; problems: string[] }> => {
  const images = new Map<string, ReadImage>()
  // rendering reports it already; this keeps the work within limits whoever calls
  if (sources.length > MAX_IMAGES) {
    return { images, problems: [`The mail has ${sources.length} images; at most ${MAX_IMAGES} are allowed.`] }
  }
  const signal = AbortSignal.timeout(timeout)
  const { origin } = new URL(serverURL)
  const problems: string[] = []
  const waiting = [...sources]
  const work = async () => {
    for (let src = waiting.shift(); src !== undefined; src = waiting.shift()) {
      const result = await readImage(src, origin, { signal })
      if ('problem' in result) problems.push(describeImage(src, result.problem))
      else images.set(src, result)
    }
  }
  await Promise.all(Array.from({ length: IMAGES_AT_ONCE }, work))
  return { images, problems }
}
