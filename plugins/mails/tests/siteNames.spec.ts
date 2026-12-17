import { describe, expect, it } from 'vitest'

import { linkSiteNames } from '../src/render/siteNames'

/** The links that the names in `text` get, and the text with them taken out again. */
const link = (text: string, sites: string[] = [], more = '') => {
  const html = linkSiteNames(`<html><head><title>a.example.com</title></head><body><p style="color:#111111">${text}</p>${more}</body></html>`, sites, '#000000')
  const paragraph = /<p[^>]*>(.*?)<\/p>/s.exec(html)![1]
  expect(paragraph.replace(/<a [^>]*>|<\/a>/g, '')).toBe(text.replace(/<a [^>]*>|<\/a>/g, ''))
  expect(html).toContain('<title>a.example.com</title>')
  return [...paragraph.matchAll(/<a href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map(([, href, name]) => `${name} > ${href}`)
}

describe('a site name is a link to itself', () => {
  it.each<[string, string, string[], string[]]>([
    ['by its ending', 'See acme.com, or blog.acme.co.uk.', [], ['acme.com > https://acme.com', 'blog.acme.co.uk > https://blog.acme.co.uk']],
    ['when the contact has it', 'On studio.example we', ['studio.example'], ['studio.example > https://studio.example']],
    ['also when the contact has the full address', 'On Studio.Example we', ['http://www.studio.example/contact'], ['Studio.Example > http://www.studio.example']],
    ['without its accents, when the mail knows that site', 'On Čajovňa.example.com we', ['cajovna.example.com'], ['Čajovňa.example.com > https://cajovna.example.com']],
    ['also when the accents are characters of their own', 'On Čajovňa.example.com we'.normalize('NFD'), ['cajovna.example.com'], [`${'Čajovňa.example.com'.normalize('NFD')} > https://cajovna.example.com`]]
  ])('%s', (_, text, sites, expected) => expect(link(text, sites)).toEqual(expected))

  it('when another link of the mail leads there', () => {
    expect(link('On Čajovňa.example.com we', [], '<a href="https://www.cajovna.example.com/a?b=1&amp;c=2">x</a>')).toEqual(['Čajovňa.example.com > https://www.cajovna.example.com'])
  })

  it.each([
    ['in brackets and quotes', '(a.com) &quot;a.com&quot; „a.com“, ‘a.com’. [a.com]!', 5],
    ['in bold, at the end and beside a line break', '<strong>a.com</strong> and<br/>a.com<br/>a.com', 3],
    ['after a text of its own', 'On <!-- -->a.com<!-- -->, we', 1]
  ])('%s', (_, text, count) => expect(link(text)).toEqual(Array(count).fill('a.com > https://a.com')))

  it('in the color of the text around it', () => {
    const html = '<body><div style="background-color:#ffffff;color:#222222"><b>a.com<br/></b>b.com</div>c.com</body>'
    expect([...linkSiteNames(html, [], '#333333').matchAll(/style="color:(#\d+);text-decoration:none"/g)].map(([, color]) => color))
      .toEqual(['#222222', '#222222', '#333333'])
  })
})

describe('no link is made', () => {
  it.each([
    // a pattern for plain letters finds "a.example.com" in it, the site of somebody else
    ['of a part of a name with accents', 'On Čajovňa.example.com and kaviareň.example.com we'],
    ['of that part when the accents are characters of their own', 'On Čajovňa.example.com we'.normalize('NFD')],
    ['of a name in another alphabet', 'On пример.com we'],
    ['of a name that is broken by an invisible character', 'On ko­sik.sk and ko​sik.sk we'],
    ['of a mail address', 'Write to jana@acme.com or jana.k@acme.com'],
    ['of a part of an address', 'See https://acme.com/a and acme.com/a and acme.com:8080'],
    ['of a file or a missing space', 'Read readme.md and Node.js. It is done.No more, done.no more and done.Net more'],
    ['of what follows another character', 'Levi&#x27;s.com Levi’s.com H&amp;M.com paral·lel.com i❤ny.com foo+bar.com foo~bar.com a_b.com'],
    ['in an address that is written out', 'https://acme.example/?site=studio.sk and https://acme.example/my%20shop.com'],
    ['of a name that goes on after an invisible character', 'On acme.com.\u200bbr and acme.com\u200b.br we'],
    ['of a name that is cut by a byte order mark', 'my\ufeffshop.com and acme.com\ufeff.br'],
    ['of a name behind a hyphen', '-acme.com and --a.com'],
    ['of a name that is partly bold', 'my<strong>shop.com</strong> and <strong>kavi</strong>aren.sk and <strong>acme.com</strong>.br'],
    ['of the end of a name in two texts', 'my<!-- -->shop.com'],
    ['of a number or a date', 'From 3.1.2027, 1.5 or 10.30']
  ])('%s', (_, text) => expect(link(text)).toEqual([]))

  it('of the end of a name that begins in a link', () => {
    expect(link('<a href="https://x.example">my</a>shop.com')).toEqual(['my > https://x.example'])
  })

  it('in a link, or in the preview line', () => {
    const html = '<body><div style="display:none;color:#111111">a.com</div><a href="https://b.com"><b>a.com</b></a></body>'
    expect(linkSiteNames(html, [], '#000000')).toBe(html)
  })
})
