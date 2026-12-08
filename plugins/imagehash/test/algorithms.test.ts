import { describe, expect, test } from 'bun:test'
import sharp from 'sharp'

import { runAlgorithm } from '../src/algorithms'

const image = await sharp({
  create: { width: 320, height: 200, channels: 3, background: { r: 200, g: 40, b: 90 } }
})
  .composite([{ input: Buffer.from('<svg width="320" height="200"><circle cx="160" cy="100" r="80" fill="#0af"/></svg>') }])
  .png()
  .toBuffer()

describe('runAlgorithm', () => {
  // 3x3 components: 4 + 2 * 3 * 3 = 22 characters
  test('blurhash returns a hash and a PNG data URL', async () => {
    const { hash, dataUrl } = await runAlgorithm('blurhash', image, {})
    expect(hash).toMatch(/^[0-9A-Za-z#$%*+,\-.:;=?@[\]^_{|}~]{22}$/)
    expect(dataUrl).toStartWith('data:image/png;base64,')
  })

  test('thumbhash returns a base64 hash and a PNG data URL', async () => {
    const { hash, dataUrl } = await runAlgorithm('thumbhash', image, {})
    expect(Buffer.from(hash, 'base64').length).toBeGreaterThan(0)
    expect(dataUrl).toStartWith('data:image/png;base64,')
  })

  test('lqip-modern stores the metadata as the hash and its data URI as the data URL', async () => {
    const { hash, dataUrl } = await runAlgorithm('lqip-modern', image, {})
    const metadata = JSON.parse(hash)
    expect(metadata).toMatchObject({ originalWidth: 320, originalHeight: 200, width: 16, height: 10, type: 'webp' })
    expect(dataUrl).toBe(metadata.dataURIBase64)
    expect(dataUrl).toStartWith('data:image/webp;base64,')
  })

  test('lqip-modern honours outputFormat and resize', async () => {
    const { hash } = await runAlgorithm('lqip-modern', image, { outputFormat: 'jpeg', resize: 32 })
    expect(JSON.parse(hash)).toMatchObject({ width: 32, height: 20, type: 'jpeg' })
  })

  test('lqip-modern rejects unknown options', () => {
    expect(() => runAlgorithm('lqip-modern', image, { quality: 10 })).toThrow()
  })

  test('unknown algorithms are rejected', () => {
    expect(() => runAlgorithm('nope', image, {})).toThrow('Unknown algorithm: nope')
  })
})
