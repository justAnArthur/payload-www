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

it('a list in the mail may go without sources, a finding about the contact may not', async () => {
  const list = [{ title: 'After the launch', observed: 'Who looks after the site.' }]
  const own = await render({ mail: { subject: 'x', blocks: [{ blockType: 'mailFindings', from: 'mail', items: list }] } })
  expect(own.problems).toEqual([])
  expect(own.html).not.toContain('Source')
  const half = await render({
    mail: { subject: 'x', blocks: [{ blockType: 'mailFindings', from: 'mail', items: [{ ...list[0], sourceName: 'Act 1' }] }] }
  })
  expect(half.problems).toEqual(['Findings (block 1), finding 1, source URL is empty in this language.'])
  expect((await render({ findings: list })).problems).toHaveLength(2)
  expect((await render({ findings: [{ ...list[0], withoutSource: false }] })).problems).toHaveLength(2)
})

it('a finding about the contact goes without a source only when somebody says so', async () => {
  const findings = [{ title: 'No address', observed: 'See [the page]({{values.result}}).', withoutSource: true, sourceName: 'left over' }]
  const { html, text, problems } = await render({ findings })
  expect(problems).toEqual([])
  expect(html).toContain('<a href="https://acme.example/r/1" style="color:#1d4ed8">the page</a>')
  expect(text).toContain('See the page (https://acme.example/r/1).')
  expect(html).not.toContain('left over')
})

describe('links in what was observed', () => {
  const observe = (observed: string) => render({ findings: [{ title: 'x', observed, withoutSource: true }] })

  it.each([
    ['two links and the space between them', '[a](https://a.example) [b](mailto:b@b.example)', 'a (https://a.example) b (b@b.example)'],
    ['brackets in an address', 'on [it](https://a.example/x_(y)).', 'on it (https://a.example/x_(y)).'],
    ['a variable in the words and in the address', '[{{contact.site}}](https://a.example/?q={{ contact.name }})', 'studio.example (https://a.example/?q=Jana%20%3C3)'],
    ['brackets that are no link', 'a [sic] (see below) [1] [x](y z)', 'a [sic] (see below) [1] [x](y z)']
  ])('%s', async (_, observed, expected) => {
    const { text, problems } = await observe(observed)
    expect(problems).toEqual([])
    expect(text).toContain(`1. x\n${expected}\n`)
  })

  it.each([
    ['an address that is not full', '[a](a.example)', '"a.example" is not a full link'],
    ['an address that runs code', '[a](javascript:alert)', 'is not a full link'],
    ['a value that is missing', '[a]({{values.none}})', '{{values.none}} has no value'],
    ['no text', ' ', 'is empty']
  ])('a problem: %s', async (_, observed, problem) => expect((await observe(observed)).problems.join()).toContain(problem))

  it('not from a value', async () => {
    const { html } = await render({
      values: [{ key: 'result', value: 'https://acme.example' }, { key: 'met', value: '[a](https://evil.example)' }, { key: 'open', value: '1' }],
      findings: [{ title: 'x', observed: 'It is {{values.met}}', withoutSource: true }]
    })
    expect(html).not.toContain('href="https://evil.example')
  })
})

describe('a hero', () => {
  const hero = {
    blockType: 'mailHero', url: 'https://acme.example/{{contact.site}}.png', alt: 'Home page of {{contact.site}}', link: '{{values.result}}',
    hasScore: true, label: 'Score', score: '{{values.met}}', of: 'of 40', site: '{{contact.site}}', note: 'Room to grow: 9 points', max: 40
  }
  const text = { blockType: 'mailText', content: richText('Hello') }
  const withHero = (change: object = {}, more: Partial<RenderMailArgs> = {}) =>
    render({ mail: { subject: 'x', blocks: [{ ...hero, ...change }, text] }, ...more })

  it('shows the picture with its link and the score as text', async () => {
    const { html, text: plain, problems, images } = await withHero()
    expect(problems).toEqual([])
    expect(images).toEqual(['https://acme.example/studio.example.png'])
    expect(html).toMatch(/<a href="https:\/\/acme\.example\/r\/1"[^>]*><img src="https:\/\/acme\.example\/studio\.example\.png" alt="Home page of studio\.example" width="558"/)
    expect(html).toMatch(/>31<span[^>]*>.*of 40<\/span>/)
    expect(html).toMatch(/width="78%" height="6".*width="22%" height="6"/)
    // readable on the bar: the name is a link already, in its color
    expect(html).toContain('<a href="https://studio.example" style="color:#ffffff;text-decoration:none">studio.example</a></strong>')
    expect(plain).toMatch(/^Score: 31 of 40 \(studio\.example\)\. Room to grow: 9 points\n\nHello/)
  })

  it('also with the picture only', async () => {
    const { html, text: plain, problems } = await withHero({ hasScore: false, score: '', label: '', link: '' })
    expect(problems).toEqual([])
    expect(html).not.toContain('class="m-bar"')
    expect(html).toContain('<img src="https://acme.example/studio.example.png"')
    expect(plain).toMatch(/^Hello/)
  })

  it.each([['0', 1], ['40', 1], ['12,5', 2]])('draws the strip for %s', async (score, cells) => {
    const { html, problems } = await withHero({ score })
    expect(problems).toEqual([])
    expect(html.match(/height="6"/g)).toHaveLength(cells)
  })

  it('goes without the strip, and then with any score', async () => {
    const { html, problems } = await withHero({ max: null, score: 'A+' })
    expect(problems).toEqual([])
    expect(html).not.toContain('height="6"')
  })

  it.each([
    ['no value for the score', { score: '{{values.none}}' }, '{{values.none}} has no value'],
    ['no score', { score: '' }, 'Hero (block 1), score is empty'],
    ['a score that is too high', { score: '41' }, '"41" is not a number from 0 to 40'],
    ['a score that is no number', { score: 'A' }, '"A" is not a number'],
    ['no alternative text', { alt: '' }, 'alternative text is empty'],
    ['a link that is not full', { link: 'acme.example' }, 'link: "acme.example" is not a full link']
  ])('a problem: %s', async (_, change, problem) => expect((await withHero(change)).problems.join()).toContain(problem))

  it('is the first block, once, and not alone', async () => {
    const problemsOf = async (...blocks: object[]) => (await render({ mail: { subject: 'x', blocks: blocks as never } })).problems
    expect(await problemsOf(text, hero)).toEqual(['Hero (block 2): it has to be the first block of the mail, and there can be one.'])
    expect(await problemsOf(hero, hero, text)).toHaveLength(1)
    expect(await problemsOf(hero)).toEqual(['The mail has no content.'])
    expect((await problemsOf(hero, { blockType: 'mailText' })).join()).toContain('Text (block 2)')
  })

  it('shows its open variables in a preview without a problem', async () => {
    const { open, problems } = await withHero({}, { design: true, values: [], contact: undefined })
    expect(problems).toEqual([])
    expect(open).toContain('{{values.met}}')
  })
})

describe('for the mail programs', () => {
  it('Outlook gets a fixed width, fonts it has, a button with padding and images that fit', async () => {
    const fonts = { heading: "'Instrument Serif', Georgia, serif", body: 'Inter, sans-serif' }
    const { html } = await render({ brand: { ...brand, fonts } })
    expect(html.match(/<!--\[if mso\]>.*?<!\[endif\]-->/gs)).toEqual([
      expect.stringMatching(/td,div,p.*Arial,sans-serif!important}h1,h2.*Georgia,serif!important/),
      expect.stringContaining('<table role="presentation" width="560"'),
      '<!--[if mso]></td></tr></table><![endif]-->'
    ])
    expect(html).not.toContain('m-ghost')
    const own = await render({ brand: { ...brand, fonts: { heading: "'Playfair Display', 'Times New Roman'", body: 'Inter, Verdana' } } })
    expect(own.html).toMatch(/td,div,p[^}]*font-family:Verdana!important}h1,h2[^}]*font-family:'Times New Roman'!important/)
    expect(html).toContain('mso-padding-alt:15px 20px')
    expect(html).toContain('width="120"')

    const image = { blockType: 'mailImage', url: 'https://acme.example/a.png', alt: 'x' }
    const widths = async (...blocks: object[]) =>
      [...(await render({ mail: { subject: 'x', blocks: blocks as never } })).html.matchAll(/<img[^>]* width="(\d+)"/g)].map(([, width]) => width)
    expect(await widths(image, { ...image, width: 600 })).toEqual(['478', '478'])
    expect(await widths({ blockType: 'mailColumns', columns: [{ blocks: [image] }, { blocks: [image] }] })).toEqual(['229', '229'])
  })

  it('an inbox shows the preview line and nothing after it', async () => {
    const { html, text } = await render()
    expect(html).toMatch(/Each one with its source\.(\u034f\u200c\u00a0){90}<\/div>/)
    expect(text).not.toContain('\u034f')
  })

  it('a text cannot put in anything of that', async () => {
    const { html } = await render({ mail: { subject: 'x</head>', blocks: [{ blockType: 'mailHeading', text: '<i class="m-ghost-start"></i></head>$&' }] } })
    expect(html).toContain('&lt;i class=&quot;m-ghost-start&quot;&gt;&lt;/i&gt;&lt;/head&gt;$&amp;')
    expect(html.match(/<\/head>/g)).toHaveLength(1)
  })
})

it('shows a divider, and the name beside a logo that is only a symbol', async () => {
  const logo = { url: 'https://acme.example/mark.png', alt: '', width: 24, height: 24 }
  const mail = { subject: 'x', blocks: [{ blockType: 'mailDivider' }, { blockType: 'mailHeading', text: 'y' }] }
  const named = await render({ mail, brand: { ...brand, logo: { ...logo, withName: true } } })
  expect(named.problems).toEqual([])
  expect(named.html).toContain('<hr')
  expect(named.html).toContain('>Acme</span>')
  expect((await render({ mail, brand: { ...brand, logo } })).html).not.toContain('>Acme</span>')
})

it('links the privacy page of the language', async () => {
  const languages = { ...brand, privacyUrl: { en: 'https://acme.example/privacy', sk: 'https://acme.example/sk/privacy' } }
  expect((await render({ brand: languages, language: 'sk' })).html).toContain('href="https://acme.example/sk/privacy"')
})

it('lists every image to check: the logo, a picked file and a link', async () => {
  const logo = { url: 'https://acme.example/logo.png', alt: 'Acme', width: 100, height: 20 }
  const blocks = [
    { blockType: 'mailImage', media: 1, alt: 'x' },
    { blockType: 'mailColumns', columns: [{ blocks: [{ blockType: 'mailImage', url: 'https://acme.example/b.png', alt: 'x' }] }] }
  ]
  const { images } = await render({ mail: { subject: 'x', blocks }, brand: { ...brand, logo }, mediaUrl: async () => 'https://cms.example.com/a.png' })
  expect(images.sort()).toEqual(['https://acme.example/b.png', 'https://acme.example/logo.png', 'https://cms.example.com/a.png'])
})

it('says in the preview already that a mail has too many images', async () => {
  const blocks = Array.from({ length: 21 }, (_, index) => ({ blockType: 'mailImage', url: `https://acme.example/${index}.png`, alt: 'x' }))
  expect((await render({ mail: { subject: 'x', blocks } })).problems).toEqual(['The mail has 21 images with the logo; at most 20 are allowed.'])
  expect((await render({ mail: { subject: 'x', blocks: blocks.slice(1) } })).problems).toEqual([])
})
