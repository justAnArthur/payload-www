import { expect, it, vi } from 'vitest'

// a name with a public address beside a private one, which a connection could pick
const lookup = vi.fn((_: string, __: object, callback: (error: null, addresses: object[]) => void) =>
  callback(null, [{ address: '93.184.215.14', family: 4 }, { address: '127.0.0.1', family: 4 }]))
vi.mock('node:dns', () => ({ lookup, default: { lookup } }))

const { readImage } = await import('../src/send/images')

it('a name may not have even one private address', async () => {
  expect(await readImage('http://mixed.example/a.png', 'https://cms.example.com', { timeout: 300 })).toEqual({
    problem: 'is at an address that is not on the public internet'
  })
  expect(lookup).toHaveBeenCalledOnce()
})
