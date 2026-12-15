import { Fragment, type ReactNode } from 'react'

import type { Interpolator } from '../variables'
import type { Theme } from './primitives'

type LexicalNode = {
  type: string
  children?: LexicalNode[]
  text?: string
  format?: number | string
  tag?: string
  fields?: { url?: string }
}

export type RichText = { root?: LexicalNode } | null | undefined

const BOLD = 1
const ITALIC = 2
const UNDERLINE = 8
const SUPPORTED = BOLD | ITALIC | UNDERLINE

const plain = (node: LexicalNode): string => node.text ?? (node.children ?? []).map(plain).join('')

type Args = { interpolate: Interpolator; theme: Theme; where: string; size: 'body' | 'small' }

/** The nodes that the editor in `blocks.ts` can make. Any other is a problem, never dropped in silence. */
export const renderRichText = (content: RichText, args: Args): ReactNode => {
  const { interpolate, theme, where, size } = args
  const root = content?.root
  if (!root || !plain(root).trim()) {
    interpolate.text(undefined, where)
    return null
  }

  const block = size === 'body'
    ? { fontFamily: theme.body, fontSize: 16, lineHeight: '25px', color: theme.colors.text }
    : { fontFamily: theme.body, fontSize: 12, lineHeight: '19px', color: theme.colors.muted }
  const margin = size === 'body' ? '16px 0 0' : '0 0 4px'

  const unsupported = (what: string) => {
    interpolate.problems.push(`${where}: mails cannot show ${what}.`)
    return null
  }

  const children = (node: LexicalNode) =>
    (node.children ?? []).map((child, index) => <Fragment key={index}>{renderNode(child)}</Fragment>)

  const renderNode = (node: LexicalNode): ReactNode => {
    switch (node.type) {
      case 'paragraph':
        return (node.children ?? []).length > 0 ? <p style={{ ...block, margin }}>{children(node)}</p> : null
      case 'list': {
        const List = node.tag === 'ol' ? 'ol' : 'ul'
        return <List style={{ ...block, margin, paddingLeft: 24 }}>{children(node)}</List>
      }
      case 'listitem':
        return <li>{children(node)}</li>
      case 'linebreak':
        return <br />
      case 'link':
      case 'autolink':
        return (
          <a
            href={interpolate.url(node.fields?.url, `${where}, link "${plain(node)}"`)}
            style={{ color: size === 'body' ? theme.colors.accent : theme.colors.muted }}
          >
            {children(node)}
          </a>
        )
      case 'text': {
        const format = Number(node.format ?? 0)
        if (format & ~SUPPORTED) return unsupported('this text format')
        let text: ReactNode = interpolate.optional(node.text, where) || node.text
        if (format & UNDERLINE) text = <u>{text}</u>
        if (format & ITALIC) text = <em>{text}</em>
        if (format & BOLD) text = <strong>{text}</strong>
        return text
      }
      default:
        return unsupported(`"${node.type}"`)
    }
  }

  return children(root)
}
