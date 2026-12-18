// @vitest-environment happy-dom
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let fields: Record<string, { value: string }>
/** Of the mail in the form; none while it is new. */
let docId: number | undefined
let listed: string[]
let rendered: { id?: number; message?: string }[]
let textIn: string[] | undefined
let approved: Record<string, string> | undefined

vi.mock('@payloadcms/ui', () => ({
  Button: ({ children, onClick }: { children: string; onClick?: () => void }) => <button type="button" onClick={onClick}>{children}</button>,
  useAllFormFields: () => [fields],
  useConfig: () => ({ config: { routes: { api: '/cms-api' } } }),
  useDocumentInfo: () => ({ id: docId }),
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
  docId = undefined
  listed = []
  rendered = []
  textIn = undefined
  approved = undefined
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
    if (endpoint.startsWith('/cms-api/mail-messages?')) {
      listed.push(endpoint)
      return Response.json({ docs: [{ id: 3, status: 'draft', contact: { name: 'Petra', email: 'petra@shop.example' } }, { id: 4, status: 'sent', contact: 9 }] })
    }
    if (endpoint === '/cms-api/mails/render') {
      const request = JSON.parse(body)
      rendered.push(request)
      const { subject, image } = request.data
      const images = image.split(' ').filter(Boolean).map((src: string) => `<img src="${src}" alt="x">`).join('')
      return Response.json({ html: `<p>${subject}</p>${images}`, problems: ['a problem'], open: [], textIn, note: request.message && 'a note', images: request.message && approved, cc: request.message && ['robin@partner.example'], bcc: request.message && ['me@acme.example'] })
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

it('fills a saved mail with a message that is picked, and with samples again', async () => {
  docId = 7
  await type('Hi', '')
  expect(listed).toEqual(['/cms-api/mail-messages?where[mail][equals]=7&depth=1&limit=100&sort=-updatedAt&select[contact]=true&select[status]=true'])
  const select = container.querySelector('select')!
  expect([...select.options].map(({ textContent }) => textContent)).toEqual(['Samples', 'Petra · petra@shop.example · draft', 'a contact you cannot see · sent'])
  expect(rendered.at(-1)).toMatchObject({ id: 7 })
  expect(rendered.at(-1)).not.toHaveProperty('message')

  await act(async () => {
    select.value = '3'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await pass(300)
  expect(rendered.at(-1)).toMatchObject({ id: 7, message: '3' })
  expect(container.textContent).toContain('a note')
  expect(container.textContent).toContain('Copy to: robin@partner.example')
  expect(container.textContent).toContain('Blind copy to: me@acme.example')

  await act(async () => {
    select.value = ''
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await pass(300)
  expect(rendered.at(-1)).not.toHaveProperty('message')
  expect(container.textContent).not.toContain('a note')
})

it('offers the languages that have text, instead of what is missing in this one', async () => {
  docId = 7
  textIn = ['sk']
  await type('', '')
  expect(container.textContent).toContain('This mail has no text in EN. It has text in SK.')
  expect(container.querySelector('a[href="?locale=sk"]')).not.toBeNull()
  expect(container.textContent).not.toContain('a problem')

  await type('Hi', '')
  expect(container.textContent).toContain('a problem')
})

it('has no picker while the mail is new', async () => {
  await type('Hi', '')
  expect(container.querySelector('select')).toBeNull()
  expect(listed).toEqual([])
})

it('says when an image of an approved message is another one now', async () => {
  docId = 7
  approved = { 'https://images.example/a.png': 'then' }
  await type('Hi', 'https://images.example/a.png')
  const select = container.querySelector('select')!
  await act(async () => {
    select.value = '3'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  // the images are asked for after a pause
  await pass(1000)
  asked.at(-1)!.answer({ data: DATA, hash: 'now' })
  await pass(10)
  expect(container.textContent).toContain('The image https://images.example/a.png changed since the approval.')
})
