// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// the client entry also holds the nav link, which imports Payload's UI and its stylesheets
vi.mock('@payloadcms/ui', () => ({}))

const client = await import('../src/exports/client')

const { useActiveId } = client

// React's act() needs to know it runs in a test
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ids = ['one', 'two', 'three']
let tops: Record<string, number>
let container: HTMLDivElement
let root: Root
let seen: ReturnType<typeof useActiveId>

const Probe = ({ list }: { list: string[] }) => {
  seen = useActiveId(list)
  return null
}

const scrollTo = async (next: Record<string, number>) => {
  tops = next
  await act(async () => {
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
  })
}

beforeEach(async () => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 5000 })
  tops = { one: 0, two: 1000, three: 2000 }
  for (const id of ids) {
    const section = document.createElement('section')
    section.id = id
    section.getBoundingClientRect = () => ({ top: tops[id] }) as DOMRect
    document.body.append(section)
  }
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root.render(<Probe list={ids}/>))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

describe('useActiveId', () => {
  it('is exported from the client entry', () => {
    expect(typeof client.useActiveId).toBe('function')
  })

  it('starts on the first section and follows the one past the upper third of the viewport', async () => {
    expect(seen[0]).toBe('one')
    await scrollTo({ one: -1200, two: 250, three: 1100 })
    expect(seen[0]).toBe('two')
    await scrollTo({ one: -2400, two: -1000, three: 290 })
    expect(seen[0]).toBe('three')
    await scrollTo({ one: -200, two: 800, three: 1800 })
    expect(seen[0]).toBe('one')
  })

  it('picks the last section at the bottom of the page, even if it never reaches the line', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 4100 })
    await scrollTo({ one: -3000, two: -1500, three: 600 })
    expect(seen[0]).toBe('three')
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
  })

  it('lets a click mark an entry before the scroll catches up', async () => {
    await act(async () => seen[1]('three'))
    expect(seen[0]).toBe('three')
  })

  it('removes the scroll and resize listeners it added when unmounted', async () => {
    act(() => root.unmount())
    const added = vi.spyOn(window, 'addEventListener')
    const removed = vi.spyOn(window, 'removeEventListener')
    root = createRoot(container)
    await act(async () => root.render(<Probe list={ids}/>))

    const listenerFor = (spy: typeof added, type: string) => spy.mock.calls.find(([event]) => event === type)?.[1]
    const onScroll = listenerFor(added, 'scroll')
    const onResize = listenerFor(added, 'resize')
    expect(onScroll).toBeTypeOf('function')
    expect(onResize).toBeTypeOf('function')
    expect(listenerFor(removed, 'scroll')).toBeUndefined()

    act(() => root.unmount())
    expect(listenerFor(removed, 'scroll')).toBe(onScroll)
    expect(listenerFor(removed, 'resize')).toBe(onResize)

    added.mockRestore()
    removed.mockRestore()
    root = createRoot(container)
  })
})
