// @vitest-environment happy-dom
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let fields: Record<string, { value: string }>

vi.mock('@payloadcms/ui', () => ({
  Button: ({ children, onClick }: { children: string; onClick?: () => void }) => <button type="button" onClick={onClick}>{children}</button>,
  useAllFormFields: () => [fields],
  useConfig: () => ({ config: { routes: { api: '/cms-api' } } }),
  useLocale: () => ({ code: 'en' })
}))

const { MailPreview } = await import('../src/client/MailPreview')

// React's act() needs to know it runs in a test
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const DATA = 'data:image/png;base64,AAAA'

let container: HTMLDivElement
let root: Root
let asked: { url: string; signal: AbortSignal; answer: (value: object) => void }[]

beforeEach(() => {
  vi.useFakeTimers()
  asked = []
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('Image', class {
    onload?: () => void
    set src(_: string) {
      queueMicrotask(() => this.onload?.())
    }
  })
  vi.stubGlobal('fetch', vi.fn(async (endpoint: string, { body, signal }: { body: string; signal: AbortSignal }) => {
    if (endpoint === '/cms-api/mails/render') {
      const { subject, image } = JSON.parse(body).data
      const images = image.split(' ').map((src: string) => `<img src="${src}" alt="x">`).join('')
      return Response.json({ html: `<p>${subject}</p>${images}`, problems: [], open: [] })
    }
    return Response.json(await new Promise<object>((answer) => asked.push({ url: JSON.parse(body).url, signal, answer })))
  }))
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  // answers what is still open, since the turns are shared by the whole panel
  for (const { answer } of asked) answer({ problem: 'late' })
  await pass(10)
  for (const { answer } of asked) answer({ problem: 'late' })
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const pass = (time: number) => act(async () => {
  await vi.advanceTimersByTimeAsync(time)
})
const type = async (subject: string, image: string) => {
  fields = { subject: { value: subject }, image: { value: image } }
  await act(async () => root.render(<MailPreview />))
  await pass(300)
}
const frame = () => container.querySelector('iframe')!.getAttribute('srcdoc') ?? ''

it('shows each change at once while an image is still loading, and asks for it once', async () => {
  const image = 'https://images.example/a.png'
  for (const subject of ['First', 'Second', 'Third', 'Fourth']) {
    await type(subject, image)
    expect(frame()).toContain(subject)
    // the browser would ask for it with its own cookies
    expect(frame()).not.toContain(image)
    await pass(500)
  }
  expect(asked.map(({ url }) => url)).toEqual([image])

  await act(async () => asked[0].answer({ data: DATA }))
  await pass(10)
  expect(frame()).toContain(DATA)
  await type('Fifth', image)
  expect(frame()).toContain(DATA)
  expect(asked).toHaveLength(1)
})

it('does not ask for an address that is being typed, and takes back what is not needed any more', async () => {
  for (const image of ['https://i', 'https://images.exam', 'https://images.example/a.png']) await type('x', image)
  await pass(800)
  expect(asked.map(({ url }) => url)).toEqual(['https://images.example/a.png'])

  await type('x', '{{values.screenshot}}')
  await pass(800)
  expect(asked).toHaveLength(1)
  expect(asked[0].signal.aborted).toBe(true)
})

it('ignores an answer that was taken back, and asks again only for what failed', async () => {
  const [a, b] = ['https://images.example/a.png', 'https://images.example/b.png']
  await type('x', a)
  await pass(800)
  await type('x', b)
  await pass(800)
  await act(async () => asked[0].answer({ problem: 'The image a is late.' }))
  await act(async () => asked[1].answer({ problem: 'The image b answers 404.' }))
  await pass(10)
  expect(container.textContent).toContain('The image b answers 404.')
  await type('x', `${a} ${b}`)
  expect(container.textContent).not.toContain('The image a is late.')
  await pass(800)
  await act(async () => asked[2].answer({ data: DATA }))

  const retry = [...container.querySelectorAll('button')].find(({ textContent }) => textContent === 'Check the images again')!
  await act(async () => retry.click())
  await pass(800)
  expect(asked.map(({ url }) => url)).toEqual([a, b, a, b])
})

it('asks for a few images at a time, for each once in strict mode, and for none after it closed', async () => {
  fields = { subject: { value: 'x' }, image: { value: Array.from({ length: 25 }, (_, index) => `https://images.example/${index}.png`).join(' ') } }
  await act(async () => root.render(<StrictMode><MailPreview /></StrictMode>))
  await pass(300)
  await pass(800)
  expect(asked).toHaveLength(4)
  await act(async () => asked[0].answer({ data: DATA }))
  await pass(10)
  expect(asked).toHaveLength(5)
  await act(async () => root.render(<p>Closed</p>))
  expect(asked.slice(1).every(({ signal }) => signal.aborted)).toBe(true)
  await act(async () => asked[1].answer({ data: DATA }))
  await pass(1000)
  expect(new Set(asked.map(({ url }) => url)).size).toBe(5)
  expect(asked).toHaveLength(5)
})

it('does not ask for more images than a mail may have', async () => {
  await type('x', Array.from({ length: 25 }, (_, index) => `https://images.example/${index}.png`).join(' '))
  await pass(800)
  for (let index = 0; index < asked.length; index++) {
    await act(async () => asked[index].answer({ data: DATA }))
    await pass(10)
  }
  expect(asked).toHaveLength(20)
})
