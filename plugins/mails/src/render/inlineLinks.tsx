import { Fragment, type ReactNode } from 'react'

import type { Interpolator } from '../variables'

/**
 * `[words](address)`. The address has no spaces, except in a placeholder, and may have pairs of brackets. With a space
 * it is no link but text: `[sic] (see below)`, `[a](b c)`.
 */
const LINK = /\[([^\][\n]+)\]\(((?:[^\s(){]|\{(?!\{)|\{\{[^{}]*\}\}|\([^\s()]*\))+)\)/g

/**
 * A plain text with links in it. The links are read before the placeholders are filled, so a value cannot bring one.
 */
export const renderInlineLinks = (
  template: string | null | undefined,
  { interpolate, where, color }: { interpolate: Interpolator; where: string; color: string }
): ReactNode => {
  if (!template?.trim()) return interpolate.text(template, where)

  // a part that is only spaces is kept
  const fill = (part: string) => interpolate.optional(part, where) || part
  const parts: ReactNode[] = []
  let end = 0
  for (const { 0: whole, 1: words, 2: address, index } of template.matchAll(LINK)) {
    parts.push(fill(template.slice(end, index)))
    parts.push(
      <a href={interpolate.url(address, `${where}, link "${words}"`)} style={{ color }}>
        {fill(words)}
      </a>
    )
    end = index + whole.length
  }
  parts.push(fill(template.slice(end)))
  return parts.map((part, index) => <Fragment key={index}>{part}</Fragment>)
}
