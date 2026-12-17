import { MAX_INLINE_BYTES } from '../constants'
import type { MailsContext } from '../options'
import type { InlineImage } from '../types'
import { loadImages, type ReadImage } from './images'

/** A fingerprint of each image, by its address. */
export type ImageHashes = Record<string, string>

export const hashesOf = (images: ReadonlyMap<string, ReadImage>): ImageHashes =>
  Object.fromEntries([...images].map(([src, { hash }]) => [src, hash]))

const describe = (src: string, what: string) => `The image ${src} ${what}`

/** The images to send in a mail, or why they cannot. */
export const loadInline = async (context: MailsContext, sources: string[]) => {
  const { images, problems } = await loadImages(context, sources)
  const size = [...new Map([...images.values()].map(({ hash, bytes }) => [hash, bytes.length])).values()]
    .reduce((sum, bytes) => sum + bytes, 0)
  if (size > MAX_INLINE_BYTES) {
    problems.push(`The images have ${(size / 1024 / 1024).toFixed(1)} MB together; at most ${MAX_INLINE_BYTES / 1024 / 1024} MB can go in a mail.`)
  }
  return { images, problems }
}

/** Addresses of the images that are not the ones in `expected`. */
export const changedImages = (images: ReadonlyMap<string, ReadImage>, expected: unknown): string[] => {
  const hashes = (expected && typeof expected === 'object' ? expected : {}) as Partial<ImageHashes>
  return [...images].filter(([src, { hash }]) => hashes[src] !== hash).map(([src]) => src)
}

/** The images of an approved mail, as they are now, with what keeps them from being sent. */
export const loadApproved = async (context: MailsContext, approved: ImageHashes) => {
  const { images, problems } = await loadInline(context, Object.keys(approved))
  const changed = changedImages(images, approved).map((src) => describe(src, 'changed since the approval.'))
  return { images, problems: [...problems, ...changed] }
}

const unescape = (attribute: string) =>
  attribute.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&amp;', '&')

/** Points each image of the HTML at the one that travels in the mail. The same file is sent once. */
export const putInline = (html: string, images: ReadonlyMap<string, ReadImage>): { html: string; inlineImages: InlineImage[] } => {
  const sent = new Map<string, InlineImage>()
  const linked = html.replace(/(<img\b[^>]*?\ssrc=")([^"]*)"/g, (_, start: string, attribute: string) => {
    const src = unescape(attribute)
    const image = images.get(src)
    if (!image) throw new Error(describe(src, 'is in the mail, but was not approved with it.'))
    const contentId = `${image.hash.slice(0, 32)}@image`
    if (!sent.has(contentId)) {
      const filename = `image-${sent.size + 1}.${image.type.split('/')[1]}`
      sent.set(contentId, { contentId, filename, contentType: image.type, content: image.bytes })
    }
    return `${start}cid:${contentId}"`
  })
  return { html: linked, inlineImages: [...sent.values()] }
}
