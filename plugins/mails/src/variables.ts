import type { Brand, KeyValueRow, Sender } from './types'

const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g
const SINGLE_BRACES = /\{[A-Za-z_][\w.]*\}/

/** Key of a custom field or a per-send value. */
export const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/

const CONTACT_FIELDS = ['name', 'email', 'company', 'site', 'country', 'language', 'source'] as const

export type Scope = {
  contact?: Partial<Record<(typeof CONTACT_FIELDS)[number], string | null>> & { fields?: KeyValueRow[] | null }
  values: KeyValueRow[]
  findingsCount: number
  sender?: Sender['from']
  brand: Brand
}

type Lookup = { known: false } | { known: true; value: string | null | undefined }

const lookUp = (scope: Scope, path: string): Lookup => {
  const [root, key, sub, ...rest] = path.split('.')
  const unknown: Lookup = { known: false }
  if (rest.length > 0 || !key) return unknown

  if (root === 'contact' && key === 'fields') {
    return sub ? { known: true, value: scope.contact?.fields?.find((row) => row.key === sub)?.value } : unknown
  }
  if (sub) return unknown

  if (root === 'contact') {
    const field = CONTACT_FIELDS.find((name) => name === key)
    return field ? { known: true, value: scope.contact?.[field] } : unknown
  }
  if (root === 'values') return { known: true, value: scope.values.find((row) => row.key === key)?.value }
  if (root === 'findings' && key === 'count') {
    return { known: true, value: scope.findingsCount > 0 ? String(scope.findingsCount) : undefined }
  }
  if (root === 'sender' && (key === 'name' || key === 'email')) return { known: true, value: scope.sender?.[key] }
  if (root === 'brand' && (key === 'name' || key === 'company')) return { known: true, value: scope.brand[key] }
  return unknown
}

export type Interpolator = {
  problems: string[]
  /** Only with `design`: the placeholders that a contact or message will fill. */
  open: string[]
  /** Fills a text that has to be there. `where` names the place in the error. */
  text: (template: string | null | undefined, where: string) => string
  /** Fills a text that may be left out of the design. */
  optional: (template: string | null | undefined, where: string) => string
  /** Fills a link and checks that it is an absolute http(s) or mailto link. */
  url: (template: string | null | undefined, where: string) => string
  /** Only with `sample`: whether the text has a placeholder that the sample fills. */
  sampled: (template: string | null | undefined) => boolean
}

/** A value for a placeholder that a contact or message will fill. */
export type Sample = (path: string) => string

/**
 * Fills `{{placeholders}}` from the scope in one pass. Whatever cannot be filled stays as it is in the
 * returned text and is added to `problems`; only a result without problems may be sent.
 *
 * `design` is for the preview of a mail without a contact: there a missing value is normal, so it is
 * listed in `open` instead. With `sample` as well, such a value is filled from it, so that the preview looks like a
 * mail; a web link with one leads to example.com.
 */
export const createInterpolator = (scope: Scope, { design = false, sample }: { design?: boolean; sample?: Sample } = {}): Interpolator => {
  const problems: string[] = []
  const open: string[] = []
  const report = (problem: string) => {
    if (!problems.includes(problem)) problems.push(problem)
  }

  const missing = (path: string) => {
    const found = lookUp(scope, path)
    return found.known && !found.value?.trim()
  }
  const sampled: Interpolator['sampled'] = (template) =>
    Boolean(design && sample && template && [...template.matchAll(PLACEHOLDER)].some(([, path]) => missing(path)))

  const fill = (template: string, where: string, encode: (value: string) => string = (value) => value) => {
    const literal = template.replace(PLACEHOLDER, '')
    if (/\{\{|\}\}/.test(literal) || /\{\{\{|\}\}\}/.test(template)) {
      report(`${where}: a placeholder is not closed or is split by formatting.`)
    }
    const single = literal.match(SINGLE_BRACES)
    if (single) report(`${where}: ${single[0]} looks like a placeholder; write it with double braces.`)

    return template.replace(PLACEHOLDER, (placeholder, path: string) => {
      const found = lookUp(scope, path)
      if (!found.known) {
        report(`${where}: ${placeholder} is not a known variable.`)
        return placeholder
      }
      const value = found.value?.trim()
      if (!value) {
        if (!design) report(`${where}: ${placeholder} has no value.`)
        else if (!open.includes(placeholder)) open.push(placeholder)
        return sample ? encode(sample(path)) : placeholder
      }
      if (/\{\{|\}\}/.test(value) || SINGLE_BRACES.test(value)) {
        report(`${where}: the value of ${placeholder} contains a placeholder itself.`)
        return placeholder
      }
      return encode(value)
    })
  }

  const text: Interpolator['text'] = (template, where) => {
    if (template?.trim()) return fill(template, where)
    report(`${where} is empty in this language.`)
    return ''
  }

  return {
    problems,
    open,
    text,
    sampled,
    optional: (template, where) => (template?.trim() ? fill(template, where) : ''),
    url: (template, where) => {
      if (!template?.trim()) return text(template, where)

      const trimmed = template.trim()
      if (sampled(trimmed) && !trimmed.startsWith('mailto:')) {
        fill(trimmed, where)
        return 'https://example.com/'
      }
      // a value that is the start of the link is the link; inside one it is a part to escape
      const startsWithValue = /^\{\{[^{}]*\}\}/.test(trimmed)
      let first = true
      const filled = fill(trimmed, where, (value) => {
        const raw = first && startsWithValue
        first = false
        return raw ? value : encodeURIComponent(value)
      })
      // a placeholder that is left was reported already
      if (filled.includes('{{')) return filled

      if (!URL.canParse(filled) || !['http:', 'https:', 'mailto:'].includes(new URL(filled).protocol)) {
        report(`${where}: "${filled}" is not a full link (https://…).`)
      }
      return filled
    }
  }
}
