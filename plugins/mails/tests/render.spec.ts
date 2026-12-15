import { describe, expect, it } from 'vitest'

import { BUILT_IN_LABELS } from '../src/labels'
import { identityProblems, type MailDesign, renderMail, type RenderMailArgs } from '../src/render/renderMail'
import { brand, richText } from './app'

const optOutUrl = 'https://cms.example.com/api/mail-contacts/opt-out/en/token'

const scan: MailDesign = {
  subject: '{{findings.count}} things on {{contact.site}}',
  preheader: 'Each one with its source.',
  blocks: [
    { blockType: 'mailHeading', eyebrow: 'A check of {{contact.site}}', text: 'What we read', level: 'h1' },
    { blockType: 'mailText', content: richText('Hi {{contact.name}}, see ', { text: 'the method', url: 'https://acme.example/method' }) },
    { blockType: 'mailStats', items: [
      { label: 'Met', note: 'Of those measured', value: '{{values.met}}', unit: 'of 40' },
      { label: 'Open', value: '{{values.open}}' }
    ] },
    { blockType: 'mailHeading', text: 'Look at these first', level: 'h2' },
    { blockType: 'mailFindings', from: 'message' },
    { blockType: 'mailColumns', columns: [
      { blocks: [{ blockType: 'mailText', content: richText('Left') }] },
      { blocks: [{ blockType: 'mailImage', url: 'https://acme.example/a.png', alt: 'A chart', width: 120 }] }
    ] },
    { blockType: 'mailButton', label: 'See all', url: '{{values.result}}' },
    { blockType: 'mailFooter', content: richText('We found you at {{contact.source}}.') }
  ]
}

const render = (change: Partial<RenderMailArgs> = {}) =>
  renderMail({
    mail: scan,
    kind: 'cold',
    language: 'en',
    brand,
    labels: BUILT_IN_LABELS.en,
    contact: { name: 'Jana <3', site: 'studio.example', source: 'https://studio.example/contact' },
    values: [
      { key: 'met', value: '31' }, { key: 'open', value: '4' }, { key: 'result', value: 'https://acme.example/r/1' }
    ],
    findings: [
      { title: 'No contact address', observed: 'The page has none.', sourceName: 'Act 1', sourceUrl: 'https://law.example/1' },
      { title: 'Old certificate', observed: 'It ends in two days.', sourceName: 'Scan', sourceUrl: 'https://acme.example/2' }
    ],
    optOutUrl,
    mediaUrl: async () => null,
    ...change
  })

describe('a mail with every block', () => {
  it('renders to HTML', async () => {
    const { subject, html, problems } = await render()
    expect(problems).toEqual([])
    expect(subject).toBe('2 things on studio.example')
    expect(html).toContain('Jana &lt;3')
    expect(html).toContain('<strong>the method</strong></a>')
    expect(html).toContain('href="https://acme.example/r/1"')
    expect(html).not.toMatch(/\{\{|undefined|\[object/)
  })

  it('renders to a text version that reads well', async () => {
    const { text } = await render()
    expect(text).toMatchInlineSnapshot(`
      "A check of studio.example


      What we read

      Hi Jana <3, see the method (https://acme.example/method)

      Met: 31 of 40 (Of those measured)

      Open: 4


      Look at these first

      1. No contact address
      The page has none.
      Source: Act 1 (https://law.example/1)

      2. Old certificate
      It ends in two days.
      Source: Scan (https://acme.example/2)

      Left

      See all (https://acme.example/r/1)

      We found you at https://studio.example/contact.

      Acme Ltd, 1 Example Street, 811 01 Bratislava. Privacy (https://acme.example/privacy)

      Prefer not to hear from us? Unsubscribe (https://cms.example.com/api/mail-contacts/opt-out/en/token)"
    `)
  })

  it('shows the identity and the opt-out without a footer block', async () => {
    const mail = { ...scan, blocks: scan.blocks!.slice(0, 1) }
    const rendered = await render({ mail })
    expect(identityProblems(rendered, { kind: 'cold', brand, optOutUrl })).toEqual([])
    expect(identityProblems({ html: '', text: '' }, { kind: 'cold', brand, optOutUrl })).toHaveLength(3)

    const transactional = await render({ mail, kind: 'transactional' })
    expect(transactional.text).toContain(brand.company)
    expect(transactional.html).not.toContain(optOutUrl)
  })

  it('finds the address also when it is written on several lines', async () => {
    const lines = { ...brand, postalAddress: '1 Example Street\n811 01  Bratislava' }
    expect(identityProblems(await render({ brand: lines }), { kind: 'cold', brand: lines, optOutUrl })).toEqual([])
  })
})

describe('what a mail cannot show is a problem', () => {
  const problemsOf = async (...blocks: MailDesign['blocks'] & object) => (await render({ mail: { subject: 'x', blocks } })).problems

  it.each([
    ['nothing', [], 'has no content'],
    ['an unknown block', [{ blockType: 'hero' }], 'cannot show this block'],
    ['an empty text', [{ blockType: 'mailText' }], 'is empty'],
    ['a file that is gone', [{ blockType: 'mailImage', media: 1, alt: 'x' }], 'does not exist any more'],
    ['no panels', [{ blockType: 'mailStats' }], 'no panel'],
    ['an empty column', [{ blockType: 'mailColumns', columns: [{ blocks: [{ blockType: 'mailHeading' }] }] }], 'column 1, Heading (block 1) is empty'],
    ['an unknown rich text node', [{
      blockType: 'mailText', content: { root: { type: 'root', children: [{ type: 'table', children: [{ type: 'text', text: 'x' }] }] } }
    }], 'cannot show "table"']
  ])('%s', async (_, blocks, problem) => {
    expect((await problemsOf(...blocks)).join()).toContain(problem)
  })
})
