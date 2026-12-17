// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('@payloadcms/ui', () => ({
  Button: ({ children, disabled, onClick }: { children: string; disabled?: boolean; onClick?: () => void }) => (
    <button type="button" disabled={disabled} onClick={onClick}>{children}</button>
  ),
  toast: { success: vi.fn(), error: vi.fn() },
  useConfig: () => ({ config: { routes: { api: '/cms-api' } } }),
  useDocumentInfo: () => ({ id: 7 }),
  useFormModified: () => false
}))

const { MessageReview } = await import('../src/client/MessageReview')

// React's act() needs to know it runs in a test
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const IMAGE = 'http://localhost:3000/api/media/file/chart.png'
const DATA = 'data:image/png;base64,AAAA'

let container: HTMLDivElement
let root: Root
/** What the browser itself was told to load. */
let loaded: string[]
let showsData: boolean
let answer: (value: object) => void
/** The answer to every question after the first. */
let later: object | undefined
let review: object
let approved: unknown

beforeEach(() => {
  loaded = []
  showsData = true
  later = undefined
  review = { status: 'draft', hash: 'h' }
  vi.stubGlobal('Image', class {
    onload?: () => void
    onerror?: () => void
    set src(src: string) {
      loaded.push(src)
      queueMicrotask(() => (showsData ? this.onload : this.onerror)?.())
    }
  })
  const images = new Promise<object>((resolve) => {
    answer = resolve
  })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/cms-api/mail-messages/7/review') {
      return Response.json({ ...review, subject: 's', html: `<p>Hi</p><img src="${IMAGE}" alt="A chart">`, problems: [] })
    }
    if (url === '/cms-api/mail-messages/7/approve') {
      approved = JSON.parse(init?.body as string)
      return Response.json({ errors: [{ message: 'no' }] }, { status: 409 })
    }
    expect([url, init?.body]).toEqual(['/cms-api/mails/images', JSON.stringify({ url: IMAGE })])
    return Response.json(later ?? (await images))
  }))
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 20))
})
const open = async () => {
  await act(async () => root.render(<MessageReview />))
  await settle()
}
const approve = () => [...container.querySelectorAll('button')].find(({ textContent }) => textContent === 'Approve')!
const frame = () => container.querySelector('iframe')!.getAttribute('srcdoc') ?? ''

it('waits for the images and says so, then shows the bytes the server got', async () => {
  await open()
  expect(approve().disabled).toBe(true)
  expect(container.textContent).toContain('Checking the images')

  answer({ data: DATA, hash: 'seen' })
  await settle()
  expect(approve().disabled).toBe(false)
  expect(container.textContent).not.toContain('Checking the images')
  expect(frame()).toContain(DATA)
  // an address given to the browser would be opened with the cookies of the approver
  expect(frame()).not.toContain(IMAGE)
  expect(loaded).toEqual([DATA])
})

it('does not let an image be approved that the recipient cannot open', async () => {
  await open()
  answer({ problem: `The image ${IMAGE} answers 403 when it is asked for without a sign-in.` })
  await settle()
  expect(approve().disabled).toBe(true)
  expect(container.textContent).toContain('answers 403 when it is asked for without a sign-in')
  expect(loaded).toEqual([])

  // the image was made public in the meantime
  later = { data: DATA, hash: 'seen' }
  await act(async () => [...container.querySelectorAll('button')].find(({ textContent }) => textContent === 'Check the images again')!.click())
  await settle()
  expect(approve().disabled).toBe(false)
})

it('does not let an image be approved that the panel cannot show', async () => {
  showsData = false
  await open()
  answer({ data: DATA, hash: 'seen' })
  await settle()
  expect(approve().disabled).toBe(true)
  expect(container.textContent).toContain('cannot be shown here')
})

it('approves the images that were shown', async () => {
  await open()
  answer({ data: DATA, hash: 'seen' })
  await settle()
  later = { data: DATA, hash: 'new' }
  review = { status: 'draft', hash: 'h2' }
  await act(async () => approve().click())
  expect(approved).toEqual({ hash: 'h', images: { [IMAGE]: 'seen' } })

  // it was refused, since the mail and the image are other ones now: those are shown, and can be approved
  await settle()
  await act(async () => approve().click())
  expect(approved).toEqual({ hash: 'h2', images: { [IMAGE]: 'new' } })
})

it('says when an image of an approved mail is another one now', async () => {
  review = { status: 'approved', images: { [IMAGE]: 'approved' } }
  await open()
  answer({ data: DATA, hash: 'seen' })
  await settle()
  expect(container.textContent).toContain('It cannot be sent yet')
  expect(container.textContent).toContain(`The image ${IMAGE} changed since the approval.`)
})
