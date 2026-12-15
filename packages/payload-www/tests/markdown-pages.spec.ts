import { describe, expect, it, vi } from 'vitest'
import type { Field, SanitizedConfig } from 'payload'

vi.mock('../src/render/metadata/query', () => ({ queryGlobal: vi.fn(async () => null) }))

import { buildLlmsDocument } from '../src/render/llms/createLlmsTxt'
import { createMarkdownFromCollections, type MarkdownSource, renderMarkdownPage } from '../src/render/llms/createMarkdownPages'
import { fieldsToMarkdown, lexicalToPlainText, type RichTextToMarkdown } from '../src/render/llms/fieldsToMarkdown'
import { createLinkResolver } from '../src/render/llms/linkResolver'
import { renderLlmsFullTxt } from '../src/render/llms/renderLlmsTxt'

const siteUrl = 'https://www.example.com'
const routing = { locales: ['en', 'sk'], defaultLocale: 'en', localePrefix: 'as-needed' }

// the shape link() builds: rows around type/reference/url/label
const linkField = {
  name: 'link',
  type: 'group',
  fields: [
    { type: 'row', fields: [{ name: 'type', type: 'radio' }, { name: 'newTab', type: 'checkbox' }] },
    { type: 'row', fields: [{ name: 'reference', type: 'relationship' }, { name: 'url', type: 'text' }, { name: 'label', type: 'text' }] }
  ]
}
const heroBlock = {
  slug: 'hero',
  fields: [{ name: 'heading', type: 'text' }, { name: 'body', type: 'richText' }, { name: 'links', type: 'array', fields: [linkField] }]
}
const pagesFields = [
  { name: 'title', type: 'text' },
  { name: 'layout', type: 'blocks', blocks: [heroBlock] },
  { name: 'slug', type: 'text' }
] as unknown as Field[]

const config = {
  collections: [
    { slug: 'pages', admin: { useAsTitle: 'title' }, fields: pagesFields },
    { slug: 'posts', admin: { useAsTitle: 'title' }, fields: [{ name: 'title', type: 'text' }, { name: 'content', type: 'richText' }] }
  ],
  globals: [],
  blocks: []
} as unknown as SanitizedConfig

const richTextToMarkdown: RichTextToMarkdown = ({ data }) => lexicalToPlainText(data)
const heading = (tag: string, text: string) => ({ root: { type: 'root', children: [{ type: 'heading', tag, children: [{ type: 'text', text }] }] } })

type Doc = Record<string, any>
const home: Doc = {
  id: 1, slug: '', title: 'Home',
  layout: [{
    blockType: 'hero',
    heading: 'Rent smarter',
    links: [
      { link: { type: 'custom', url: '/demo', label: 'Book a demo' } },
      { link: { type: 'reference', reference: { relationTo: 'pages', value: { id: 2, slug: 'about' } }, label: 'About us' } },
      { link: { type: 'reference', reference: { relationTo: 'posts', value: 10 }, label: 'Our [first] post' } },
      { link: { type: 'custom', url: '#pricing', label: 'Jump down' } }
    ]
  }]
}
const about: Doc = { id: 2, slug: 'about', title: 'About', layout: [] }
const post: Doc = { id: 10, slug: 'hello', title: 'Hello', content: heading('h2', 'Hello world') }

const entry = (doc: Doc, path: string) => ({ doc, url: siteUrl + path, alternates: { canonical: siteUrl + path, languages: {} }, lastModified: '' })

const source = (collectionSlug: string, byPath: Record<string, Doc>, pathPrefix?: string): MarkdownSource => ({
  collectionSlug,
  pathPrefix,
  payloadConfig: Promise.resolve(config),
  getRouting: async () => routing,
  getServerSideURL: () => siteUrl,
  listDocs: async () => Object.entries(byPath).map(([path, doc]) => entry(doc, path === '/' ? '' : path)),
  findDoc: async pathname => {
    const key = pathname.replace(/\/+$/, '') || '/'
    return byPath[key] ? entry(byPath[key], key === '/' ? '' : key) : null
  }
})

const pages = source('pages', { '/': home, '/about': about })
const posts = source('posts', { '/posts/hello': post }, 'posts')
const sources = [pages, posts]

describe('link groups', () => {
  const resolveLink = createLinkResolver({
    siteUrl, locale: 'en', routing: routing as never, pathPrefixes: { posts: 'posts' },
    urlsById: new Map([['posts:10', `${siteUrl}/posts/hello`]])
  })
  const markdown = (withResolver: boolean) => fieldsToMarkdown({
    fields: pagesFields, data: home, richTextToMarkdown, resolveLink: withResolver ? resolveLink : undefined
  })

  it('prints [label](url) for custom, populated and id-only references', () => {
    const output = markdown(true)
    expect(output).toContain(`[Book a demo](${siteUrl}/demo)`)
    expect(output).toContain(`[About us](${siteUrl}/about)`)
    expect(output).toContain(`[Our \\[first\\] post](${siteUrl}/posts/hello)`)
  })

  it('prints the label alone for in-page anchors and without a resolver', () => {
    expect(markdown(true)).toMatch(/^Jump down$/m)
    expect(markdown(false)).toMatch(/^Book a demo$/m)
    expect(markdown(false)).not.toContain('](')
  })

  it('prefixes internal links with the locale', () => {
    const sk = createLinkResolver({ siteUrl, locale: 'sk', routing: routing as never, pathPrefixes: {} })
    expect(sk({ type: 'reference', reference: { relationTo: 'pages', value: { id: 2, slug: 'o-nas' } } })).toBe(`${siteUrl}/sk/o-nas`)
    expect(sk({ type: 'custom', url: 'mailto:sales@example.com' })).toBe('mailto:sales@example.com')
    expect(sk({ type: 'custom', url: '//evil.example' })).toBeUndefined()
  })
})

describe('array rows of a label and a URL', () => {
  const richText = (text: string) => ({ root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] } })
  const resolveLink = createLinkResolver({ siteUrl, locale: 'en', routing: routing as never, pathPrefixes: {} })
  const render = (rowFields: unknown[], rows: unknown[]) => fieldsToMarkdown({
    fields: [{ name: 'links', type: 'array', fields: rowFields }] as unknown as Field[],
    data: { links: rows }, richTextToMarkdown, resolveLink
  })
  const label = { name: 'label', type: 'text' }
  const url = { name: 'url', type: 'text' }

  it('prints each row as a link, through layout rows and the id payload adds', () => {
    const fields = [{ type: 'row', fields: [label, url] }, { name: 'id', type: 'text', admin: { hidden: true } }]
    expect(render(fields, [
      { id: 'a', label: 'Profile', url: 'https://example.org/me' },
      { id: 'b', label: 'Write to us', url: 'mailto:hello@example.com' },
      { id: 'c', label: 'Pricing', url: '/pricing' }
    ])).toBe(`[Profile](https://example.org/me)\n\n[Write to us](mailto:hello@example.com)\n\n[Pricing](${siteUrl}/pricing)`)
  })

  it('prints rows that hold the fields of link() directly', () => {
    expect(render(linkField.fields, [
      { type: 'custom', label: 'Demo', url: '/demo' },
      { type: 'reference', label: 'About us', url: '/stale', reference: { relationTo: 'pages', value: { id: 2, slug: 'about' } } }
    ])).toBe(`[Demo](${siteUrl}/demo)\n\n[About us](${siteUrl}/about)`)
  })

  it('prints the label alone when the URL is empty or means nothing off the page', () => {
    expect(render([label, url], [{ label: 'Soon', url: '' }, { label: 'Jump down', url: '#pricing' }])).toBe('Soon\n\nJump down')
  })

  it('prints what the generic walk prints when the fields are not a text label and a URL', () => {
    const reference = { name: 'reference', type: 'relationship' }
    const richLabel = { name: 'label', type: 'richText' }
    const label1 = richText('Rich label')
    expect(render([richLabel, url], [{ label: label1, url: '/a' }])).toBe('Rich label')
    expect(render([richLabel, reference], [{ label: label1, reference: 2 }])).toBe('Rich label')
    expect(render([{ ...label, hasMany: true }, url], [{ label: ['One', 'Two'], url: '/a' }])).toBe('One\n\nTwo')
    expect(render([label, url, { name: 'appearance', type: 'textarea' }], [{ label: 'Card', url: '/card', appearance: 'Looks calm.' }])).toBe('Card\n\nLooks calm.')
    expect(render([{ name: 'label', type: 'select' }, url], [{ label: 'docs', url: '/docs' }])).toBe('')
  })

  it('prints nothing for an empty row, in any array', () => {
    const normal = { label: 'A', url: 'https://a.b', text: 'Copy.' }
    for (const empty of [null, undefined]) {
      expect.soft(() => render([label, url], [empty, normal]), `link rows, ${empty}`).not.toThrow()
      expect.soft(() => render([{ name: 'text', type: 'text' }], [empty, normal]), `text rows, ${empty}`).not.toThrow()
    }
    expect(render([label, url], [null, normal, undefined])).toBe('[A](https://a.b)')
    expect(render([{ name: 'text', type: 'text' }], [null, normal, undefined])).toBe('Copy.')
  })

  it('counts copy inside tabs and unnamed groups as another field of the row', () => {
    const note = { name: 'note', type: 'textarea' }
    for (const wrapper of [{ type: 'tabs', tabs: [{ label: 'More', fields: [note] }] }, { type: 'group', fields: [note] }])
      expect.soft(render([label, url, wrapper], [{ label: 'Card', url: '/card', note: 'Copy.' }]), wrapper.type).toBe('Card\n\nCopy.')
  })

  it('loses no text when a row or a group gives no link', () => {
    expect(render([label, url], [{ label: 'Docs', url: 'docs.example.com/start' }, { label: '', url: 'see a.b' }]))
      .toBe('Docs\n\ndocs.example.com/start\n\nsee a.b')
    const group = [{ name: 'cta', type: 'group', fields: [label, url] }]
    expect(render(group, [{ cta: { label: 'Docs', url: 'docs.example.com/start' } }])).toBe('Docs\n\ndocs.example.com/start')
    const richGroup = [{ name: 'cta', type: 'group', fields: [{ name: 'label', type: 'richText' }, url] }]
    expect(render(richGroup, [{ cta: { label: richText('Rich label'), url: '/a' } }])).toBe('Rich label')
  })

  it('takes the typed URL of a row whose own type select is not the switch of link()', () => {
    expect(render([{ name: 'type', type: 'select' }, label, url], [{ type: 'github', label: 'Code', url: 'https://example.org/code' }]))
      .toBe('[Code](https://example.org/code)')
  })

  it('leaves rows with more copy, and fields opted out, to the generic walk', () => {
    expect(render([label, url, { name: 'text', type: 'textarea' }], [{ label: 'Card', url: '/card', text: 'Copy.' }])).toBe('Card\n\nCopy.')
    const hiddenUrl = { ...url, custom: { '@justanarthur/payload-www': { markdown: false } } }
    expect(render([label, hiddenUrl], [{ label: 'Card', url: '/card' }])).toBe('Card')
  })
})

describe('a group of a label and a URL', () => {
  it('prints as a link without the type field of link()', () => {
    const resolveLink = createLinkResolver({ siteUrl, locale: 'en', routing: routing as never, pathPrefixes: {} })
    const fields = [{ name: 'cta', type: 'group', fields: [{ name: 'label', type: 'text' }, { name: 'url', type: 'text' }] }] as unknown as Field[]
    expect(fieldsToMarkdown({ fields, data: { cta: { label: 'Demo', url: '/demo' } }, richTextToMarkdown, resolveLink })).toBe(`[Demo](${siteUrl}/demo)`)
  })
})

describe('links with fields the host leaves out', () => {
  const resolveLink = createLinkResolver({ siteUrl, locale: 'en', routing: routing as never, pathPrefixes: {} })
  const text = (name: string, extra = {}) => ({ name, type: 'text', ...extra })
  const optedOut = { custom: { '@justanarthur/payload-www': { markdown: false } } }
  const type = { name: 'type', type: 'radio' }
  const reference = { name: 'reference', type: 'relationship' }
  const value = { label: 'A', url: 'https://a.b' }
  const custom = { ...value, type: 'custom' }
  const about = { relationTo: 'pages', value: { id: 2, slug: 'about' } }

  const cases: [string, unknown[], Doc, string][] = [
    ['a url with markdown: false', [text('label'), text('url', optedOut)], value, 'A'],
    ['a url with admin.hidden', [text('label'), text('url', { admin: { hidden: true } })], value, 'A'],
    ['a url hidden by its condition', [text('label'), text('url', { admin: { condition: () => false } })], value, 'A'],
    ['a label with markdown: false', [text('label', optedOut), text('url')], value, ''],
    ['a url with markdown: false next to a type and a reference', [type, reference, text('url', optedOut), text('label')], custom, 'A'],
    ['a reference with markdown: false', [type, { ...reference, ...optedOut }, text('url'), text('label')], { label: 'A', type: 'reference', reference: about }, 'A']
  ]
  it.each(cases)('keeps %s out, in a group and in an array row', (_, fields, link, expected) => {
    const group = [{ name: 'cta', type: 'group', fields }] as unknown as Field[]
    const rows = [{ name: 'links', type: 'array', fields }] as unknown as Field[]
    expect.soft(fieldsToMarkdown({ fields: group, data: { cta: link }, richTextToMarkdown, resolveLink }), 'group').toBe(expected)
    expect.soft(fieldsToMarkdown({ fields: rows, data: { links: [link] }, richTextToMarkdown, resolveLink }), 'row').toBe(expected)
  })

  it('uses the typed URL when there is a reference field but no type and no document', () => {
    const fields = [{ name: 'links', type: 'array', fields: [reference, text('url'), text('label')] }] as unknown as Field[]
    const data = { links: [{ ...value, reference: null }, { label: 'About', url: '', reference: about }] }
    expect(fieldsToMarkdown({ fields, data, richTextToMarkdown, resolveLink })).toBe(`[A](https://a.b)\n\n[About](${siteUrl}/about)`)
  })
})

describe('markdown: false', () => {
  it('leaves out marked fields and blocks', () => {
    const fields = [{
      name: 'layout', type: 'blocks', blocks: [
        { slug: 'card', fields: [{ name: 'label', type: 'text' }, { name: 'icon', type: 'text', custom: { '@justanarthur/payload-www': { markdown: false } } }] },
        { slug: 'window', custom: { '@justanarthur/payload-www': { markdown: false } }, fields: [{ name: 'toolbar', type: 'text' }] }
      ]
    }] as unknown as Field[]
    const data = { layout: [{ blockType: 'card', label: 'Fleet', icon: 'CarFront' }, { blockType: 'window', toolbar: 'camasys.com' }] }
    expect(fieldsToMarkdown({ fields, data, richTextToMarkdown })).toBe('Fleet')
  })
})

describe('llms-full.txt links', () => {
  it('resolves id-only references through the listing', async () => {
    const full = renderLlmsFullTxt(await buildLlmsDocument(sources, { richTextToMarkdown, globalSlug: false }, true))
    expect(full).toContain(`[Our \\[first\\] post](${siteUrl}/posts/hello)`)
  })
})

describe('renderMarkdownPage', () => {
  it('renders the page content, adding the title when the page has no h1', async () => {
    const page = await renderMarkdownPage(sources, '/', { richTextToMarkdown, append: 'More: /llms.txt' })
    expect(page?.url).toBe(siteUrl)
    expect(page?.body.startsWith('# Home\n\nRent smarter\n\n')).toBe(true)
    expect(page?.body).toContain(`[Book a demo](${siteUrl}/demo)`)
    expect(page?.body.endsWith('More: /llms.txt\n')).toBe(true)
  })

  it('keeps an h1 of its own and finds documents in later collections', async () => {
    const withH1 = source('posts', { '/posts/hello': { ...post, content: heading('h1', 'Hello world') } }, 'posts')
    const page = await renderMarkdownPage([pages, withH1], '/posts/hello', {
      richTextToMarkdown: ({ data }) => '# ' + lexicalToPlainText(data)
    })
    expect(page?.body).toBe('# Hello world\n')
  })

  it('answers excluded and unknown paths with null', async () => {
    expect(await renderMarkdownPage(sources, '/about', { richTextToMarkdown, exclude: [`${siteUrl}/about`] })).toBeNull()
    expect(await renderMarkdownPage(sources, '/missing', { richTextToMarkdown })).toBeNull()
  })
})

describe('createMarkdownFromCollections', () => {
  const get = (path: string[] | undefined, options = {}) =>
    createMarkdownFromCollections(sources, { richTextToMarkdown, ...options })(new Request(siteUrl), { params: Promise.resolve({ path }) })

  it('serves a page as text/markdown with Vary: Accept and its canonical URL', async () => {
    const response = await get(undefined)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
    expect(response.headers.get('vary')).toBe('Accept')
    expect(response.headers.get('link')).toBe(`<${siteUrl}>; rel="canonical"`)
    expect(await response.text()).toContain('Rent smarter')
  })

  it('answers a missing page with a Markdown 404', async () => {
    const response = await get(['nope'])
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
    expect(response.headers.get('vary')).toBe('Accept')
    expect(await response.text()).toBe(`# Page not found\n\nThis page does not exist on example.com.\n\n- Site overview for assistants: ${siteUrl}/llms.txt\n- Sitemap: ${siteUrl}/sitemap.xml\n`)
  })

  it('takes a custom 404 body', async () => {
    const response = await get(['nope'], { notFound: (path: string) => `# Gone: ${path}` })
    expect(await response.text()).toBe('# Gone: /nope\n')
  })
})
