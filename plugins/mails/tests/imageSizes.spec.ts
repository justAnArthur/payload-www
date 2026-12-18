import { describe, expect, it } from 'vitest'

import { BUILT_IN_LABELS } from '../src/labels'
import { renderMail } from '../src/render/renderMail'
import { putInline } from '../src/send/inline'
import { brand, richText } from './app'

const LOGO = 'https://acme.example/logo.png'
const HERO = 'https://acme.example/hero.png'
const FIXED = 'https://acme.example/fixed.png'
const WIDE = 'https://acme.example/wide.png'
const IN_COLUMN = 'https://acme.example/column.png'

const render = (withName: boolean) =>
  renderMail({
    mail: {
      subject: 'x',
      blocks: [
        { blockType: 'mailHero', url: HERO, alt: 'Hero', hasScore: false },
        { blockType: 'mailImage', url: FIXED, alt: 'Fixed', width: 240 },
        { blockType: 'mailImage', url: WIDE, alt: 'Wide' },
        { blockType: 'mailColumns', columns: [
          { blocks: [{ blockType: 'mailText', content: richText('Left') }] },
          { blocks: [{ blockType: 'mailImage', url: IN_COLUMN, alt: 'In a column', width: 600 }] }
        ] }
      ]
    },
    kind: 'cold',
    language: 'en',
    // a large file, shown small
    brand: { ...brand, logo: { url: LOGO, alt: withName ? '' : 'Acme', width: 32, height: 32, withName } },
    labels: BUILT_IN_LABELS.en,
    contact: { name: 'Jana' },
    values: [],
    findings: [],
    optOutUrl: 'https://cms.example.com/opt-out',
    mediaUrl: async () => null
  })

type Img = { src: string; width?: string; height?: string; style: Record<string, string> }

const imagesOf = (html: string): Img[] =>
  (html.match(/<img\b[^>]*>/g) ?? []).map((tag) => {
    const attribute = (name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
    const style = Object.fromEntries(
      (attribute('style') ?? '').split(';').filter(Boolean).map((rule) => {
        const at = rule.indexOf(':')
        return [rule.slice(0, at).trim(), rule.slice(at + 1).trim()]
      })
    )
    return { src: attribute('src') ?? '', width: attribute('width'), height: attribute('height'), style }
  })

/** Each image whose size is fixed carries it in its style too, as mail programs whose own rules beat attributes need. */
const expectSizes = (images: Img[], src: (url: string) => string) => {
  const by = (url: string) => images.find((image) => image.src === src(url))
  expect(by(LOGO)).toMatchObject({
    width: '32', height: '32', style: { width: '32px', height: '32px', 'max-width': '32px' }
  })
  expect(by(FIXED)).toMatchObject({ width: '240', style: { width: '240px', 'max-width': '100%', height: 'auto' } })
  // as wide as the room: Outlook gets it as an attribute, the others fill the room
  expect(by(WIDE)).toMatchObject({ width: '478', style: { width: '100%', 'max-width': '100%', height: 'auto' } })
  expect(by(IN_COLUMN)?.style).toMatchObject({ width: '600px', 'max-width': '100%', height: 'auto' })
  expect(Number(by(IN_COLUMN)?.width)).toBeLessThan(600)
  expect(by(HERO)).toMatchObject({ width: '558', style: { width: '100%', height: 'auto' } })
  expect(images).toHaveLength(5)
}

describe('the size of each image', () => {
  it.each([true, false])('is in its style as well as in its attributes (the logo with the name: %s)', async (withName) => {
    const { html, problems } = await render(withName)
    expect(problems).toEqual([])
    expectSizes(imagesOf(html), (url) => url)
  })

  it('stays when the images travel in the mail', async () => {
    const { html, images } = await render(true)
    const read = new Map(images.map((src, index) => [
      src, { type: 'image/png', bytes: Buffer.from(src), hash: String(index).repeat(64) }
    ]))
    const inline = putInline(html, read)
    expect(inline.inlineImages).toHaveLength(5)
    expectSizes(imagesOf(inline.html), (url) => `cid:${read.get(url)?.hash.slice(0, 32)}@image`)
    // nothing but the address changed
    expect(inline.html.replace(/src="[^"]*"/g, '')).toBe(html.replace(/src="[^"]*"/g, ''))
  })
})
