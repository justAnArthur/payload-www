/**
 * Gmail and Apple Mail turn the name of a website into a blue link of their own, which cannot be read on a dark
 * background. They leave a name alone that is a link already, so each gets one that looks like the text around it.
 */

/** A letter with its accents, which can be characters of their own (as macOS writes them), or a digit. */
const CHARACTER = '\\p{L}\\p{M}\\p{N}'

/**
 * A whole name: not a part of a longer one, of a mail address or of a link. Any alphabet counts, so that of "Čajovňa.example"
 * nothing is left over that looks like "a.example", the site of somebody else.
 */
const NAME = new RegExp(
  `(?<![${CHARACTER}\\p{Cf}@._/:-])(?:[${CHARACTER}-]+\\.)+[${CHARACTER}]{2,}`
  + `(?![${CHARACTER}\\p{Cf}@_-]|\\.[${CHARACTER}]|/\\S|:\\d)`,
  'gu'
)

/**
 * Endings that make a name a website also when nothing else in the mail says so. Others ("readme.md", "Node.js") can
 * be something else. In small letters, because "the end.No" is a missing space.
 */
const ENDINGS = new Set((
  'com net org info biz eu app dev io shop store online site '
  + 'at be bg ch cz de dk ee es fi fr gr hr hu ie it lt lu lv nl no pl pt ro se si sk ua uk us'
).split(' '))

const ASCII = /^[\x21-\x7e]+$/
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta'])
const TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)([^>]*)>|[^<]+/gi

/** `undefined` for what is no address. */
const read = (address: string): URL | undefined => {
  const full = /^https?:\/\//i.test(address) ? address : `https://${address}`
  return URL.canParse(full) ? new URL(full) : undefined
}

/** Where the sites are that the mail names by their address, by host with and without "www.". */
const knownHosts = (html: string, sites: (string | null | undefined)[]) => {
  const hosts = new Map<string, string>()
  const add = (url: URL | undefined) => {
    if (!url) return
    const { protocol, hostname } = url
    const address = `${protocol}//${hostname}`
    hosts.set(hostname, address)
    const twin = hostname.startsWith('www.') ? hostname.slice(4) : `www.${hostname}`
    if (!hosts.has(twin)) hosts.set(twin, address)
  }
  // a contact's site may be written as a name with accents, which is not where the site is
  for (const site of sites) if (site && ASCII.test(site.trim())) add(read(site.trim()))
  for (const [, href] of html.matchAll(/\shref="(https?:[^"]*)"/g)) add(read(href.replaceAll('&amp;', '&')))
  return hosts
}

/** Where the site with this name is, or `undefined` when the name alone does not say it. */
const addressOf = (name: string, known: Map<string, string>): string | undefined => {
  const host = read(name)?.hostname
  if (!host) return undefined
  const found = known.get(host)
  if (found) return found
  if (ASCII.test(name)) return ENDINGS.has(name.slice(name.lastIndexOf('.') + 1)) ? `https://${host}` : undefined
  // "Čajovňa.example" is at cajovna.example, but only the mail can say so
  return known.get(name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())
}

/** `html` is what React wrote: each attribute and text is escaped, so a `>` always ends a tag. */
export const linkSiteNames = (html: string, sites: (string | null | undefined)[], fallbackColor: string): string => {
  const known = knownHosts(html, sites)
  const start = html.indexOf('<body')
  const open: { color: string; skip: boolean }[] = [{ color: fallbackColor, skip: false }]

  const body = html.slice(start).replace(TOKEN, (token, close?: string, name?: string, attributes = '') => {
    if (name) {
      const tag = name.toLowerCase()
      if (close) open.pop()
      else if (!VOID.has(tag)) {
        const { color, skip } = open[open.length - 1]
        open.push({
          color: /(?<![\w-])color:([^;"]+)/.exec(attributes)?.[1] ?? color,
          skip: skip || tag === 'a' || /display:\s*none/.test(attributes)
        })
      }
      return token
    }
    const { color, skip } = open[open.length - 1]
    if (token.startsWith('<') || skip) return token
    return token.replace(NAME, (site) => {
      const address = addressOf(site, known)
      return address ? `<a href="${address}" style="color:${color};text-decoration:none">${site}</a>` : site
    })
  })
  return html.slice(0, start) + body
}
