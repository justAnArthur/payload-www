/**
 * Gmail and Apple Mail turn the name of a website into a blue link of their own, which cannot be read on a dark
 * background. They leave a name alone that is a link already, so each gets one that looks like the text around it.
 * Nobody sees such a link before the mail goes out, so in doubt there is none.
 */

/** A letter with its accents, which can be characters of their own (as macOS writes them), a digit or a hyphen. */
const CHARACTER = '[\\p{L}\\p{M}\\p{N}-]'
const LABEL = `[\\p{L}\\p{N}]${CHARACTER}*`
/** A space that can be seen: `\s` has U+FEFF too, which copied text may bring into a name. */
const SPACE = '[^\\S\\uFEFF]'

/**
 * A whole name, from one space to the next but for the punctuation around it. Whatever else touches it may be a part of
 * it: "Levi's.com" is not the site "s.com", and "Čajovňa.example" not the site "a.example".
 */
// an escaped quote counts as several, see `linkRun`
const NAME = new RegExp(
  `(?<=(?:^|${SPACE})[\\p{Ps}\\p{Pi}"']{0,12})(?:${LABEL}\\.)+${CHARACTER}{2,}`
  + '(?=[\\p{Pe}\\p{Pf}\\p{Pi}"\'.,;:!?…]{0,12}' + `(?:${SPACE}|$))`,
  'gu'
)

/**
 * Endings that make a name a website also when nothing else in the mail says so. Others can be something else: a file
 * ("readme.md"), or a word after a missing space ("done.no"). In small letters, because "done.Net" is such a word too.
 */
const ENDINGS = new Set((
  'com net org info biz eu app dev io shop store online site '
  + 'bg ch cz de dk ee fi fr gr hr hu ie lt lu lv nl pl pt ro sk ua uk'
).split(' '))

const ASCII = /^[\x21-\x7e]+$/
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta'])
/** Text goes on through these. Every other element ends it. */
const INLINE = new Set(['a', 'b', 'em', 'i', 'span', 'strong', 'u'])
const TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)([^>]*)>|[^<]+/gi
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" }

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

type Text = { html: string; color: string; skip: boolean }

/** The texts that a reader sees as one, with a link on each name that is whole in one of them. */
const linkRun = (texts: Text[], known: Map<string, string>) => {
  // an escaped character is repeated to the length it has in the HTML, so that the places stay the same
  const plain = texts.map(({ html }) => html.replace(/&(?:amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity].repeat(entity.length)))
  const names = [...plain.join('').matchAll(NAME)].map(({ 0: name, index }) => ({ name, start: index, end: index + name.length }))

  let offset = 0
  for (const text of texts) {
    const start = offset
    const { html, color, skip } = text
    offset += html.length
    if (skip) continue
    let done = 0
    let linked = ''
    for (const name of names) {
      const address = name.start >= start && name.end <= offset && addressOf(name.name, known)
      if (!address) continue
      linked += `${html.slice(done, name.start - start)}<a href="${address}" style="color:${color};text-decoration:none">${name.name}</a>`
      done = name.end - start
    }
    text.html = linked + html.slice(done)
  }
}

/** `html` is what React wrote: each attribute and text is escaped, so a `>` always ends a tag. */
export const linkSiteNames = (html: string, sites: (string | null | undefined)[], fallbackColor: string): string => {
  const known = knownHosts(html, sites)
  const start = html.indexOf('<body')
  const open = [{ color: fallbackColor, skip: false }]
  const parts: { html: string }[] = []
  const runs: Text[][] = [[]]

  for (const [token, close, name, attributes] of html.slice(start).matchAll(TOKEN)) {
    const { color, skip } = open[open.length - 1]
    if (!name) {
      // a comment too: React puts one between two texts
      const text = { html: token, color, skip }
      parts.push(text)
      if (!token.startsWith('<')) runs[runs.length - 1].push(text)
      continue
    }
    const tag = name.toLowerCase()
    parts.push({ html: token })
    if (!INLINE.has(tag)) runs.push([])
    if (close) open.pop()
    else if (!VOID.has(tag)) {
      open.push({
        color: /(?<![\w-])color:([^;"]+)/.exec(attributes)?.[1] ?? color,
        skip: skip || tag === 'a' || /display:\s*none/.test(attributes)
      })
    }
  }
  for (const run of runs) linkRun(run, known)
  return html.slice(0, start) + parts.map((part) => part.html).join('')
}
