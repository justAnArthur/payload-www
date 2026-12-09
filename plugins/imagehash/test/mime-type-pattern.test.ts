import { describe, expect, test } from 'bun:test'
import type { CollectionBeforeChangeHook, Config } from 'payload'
import sharp from 'sharp'

import { imageHashPlugin, type BlurhashPluginOptions } from '../src'

const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#c8285a' } })
  .png()
  .toBuffer()

// The fields Payload needs are irrelevant here: the plugin only reads `collections`.
const config = { collections: [{ slug: 'media', upload: true, fields: [] }] } as unknown as Config

async function hookFor(options?: BlurhashPluginOptions): Promise<CollectionBeforeChangeHook> {
  const { collections } = await imageHashPlugin(options)(config)
  const hook = collections?.[0]?.hooks?.beforeChange?.[0]
  if (!hook) throw new Error('the plugin added no beforeChange hook')
  return hook
}

async function hashes(hook: CollectionBeforeChangeHook, mimeType: unknown): Promise<boolean> {
  const data = { mimeType }
  const args = { data, req: { file: { data: image } } } as unknown as Parameters<CollectionBeforeChangeHook>[0]
  const result = await hook(args)
  if (result === data) return false
  expect(result).toMatchObject({ mimeType, blurhashHash: expect.any(String) })
  return true
}

describe('mimeTypePattern', () => {
  test('the default image/* hashes every image type and nothing else', async () => {
    const hook = await hookFor()
    for (const mimeType of ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/vnd.microsoft.icon']) {
      expect(await hashes(hook, mimeType)).toBe(true)
    }
    for (const mimeType of ['application/pdf', 'video/mp4', 'text/plain', 'image', 'image/', 'image/png/x', 'IMAGE/PNG', 'x-image/png']) {
      expect(await hashes(hook, mimeType)).toBe(false)
    }
  })

  test('brace sets pick listed types', async () => {
    const hook = await hookFor({ mimeTypePattern: 'image/{png,jpeg}' })
    expect(await hashes(hook, 'image/png')).toBe(true)
    expect(await hashes(hook, 'image/jpeg')).toBe(true)
    expect(await hashes(hook, 'image/webp')).toBe(false)
  })

  test('negated extglobs exclude a type', async () => {
    const hook = await hookFor({ mimeTypePattern: 'image/!(svg+xml)' })
    expect(await hashes(hook, 'image/png')).toBe(true)
    expect(await hashes(hook, 'image/svg+xml')).toBe(false)
    // minimatch 10 matched an empty subtype here; 11 does not, like image/*.
    expect(await hashes(hook, 'image/')).toBe(false)
  })

  test('character classes and ? wildcards', async () => {
    const hook = await hookFor({ mimeTypePattern: 'image/[jp]?g' })
    expect(await hashes(hook, 'image/jpg')).toBe(true)
    expect(await hashes(hook, 'image/png')).toBe(true)
    expect(await hashes(hook, 'image/jpeg')).toBe(false)
  })

  test('a leading ! negates the whole pattern', async () => {
    const hook = await hookFor({ mimeTypePattern: '!image/svg+xml' })
    expect(await hashes(hook, 'image/png')).toBe(true)
    expect(await hashes(hook, 'application/pdf')).toBe(true)
    expect(await hashes(hook, 'image/svg+xml')).toBe(false)
  })

  test('*/* matches any type', async () => {
    const hook = await hookFor({ mimeTypePattern: '*/*' })
    expect(await hashes(hook, 'application/pdf')).toBe(true)
    expect(await hashes(hook, 'image/png')).toBe(true)
    expect(await hashes(hook, 'image')).toBe(false)
  })

  test('an empty mimeType is skipped', async () => {
    expect(await hashes(await hookFor(), '')).toBe(false)
  })

  // Pins the current behaviour: minimatch throws on a non-string path.
  test('a missing mimeType throws a TypeError', async () => {
    const hook = await hookFor()
    await expect(hashes(hook, undefined)).rejects.toThrow(TypeError)
  })
})
