import type { Block, Field, FlattenedBlock, RichTextField } from 'payload'

/** Data of one row of a `blocks` field, as stored on the document. */
export type LlmsBlockData = { blockType: string; [key: string]: unknown }

/**
 * Turns one layout block into markdown for `llms-full.txt`. Return a string to replace the
 * generic output for that block (`''` drops it), or `undefined` to fall back to the generic walk.
 */
export type SerializeBlock = (block: LlmsBlockData) => string | undefined

export type RichTextToMarkdown = (args: { field: RichTextField; data: unknown }) => string

/** Absolute URL of a `link()` field value (`{ type, url, reference, label }`), or `undefined` when it points nowhere. */
export type ResolveLink = (link: Record<string, unknown>) => string | undefined

export type FieldsToMarkdownArgs = {
  fields: Field[]
  data: unknown
  richTextToMarkdown: RichTextToMarkdown
  serializeBlock?: SerializeBlock
  /** Resolves `blockReferences` slugs; pass the sanitized config's `blocks`. */
  blocks?: (Block | FlattenedBlock)[]
  /**
   * Turns `link()` groups, and array rows of a label and a URL, into `[label](url)`. Without it,
   * or when it returns nothing, only the label is printed.
   */
  resolveLink?: ResolveLink
}

// slug and the SEO group carry no page content (the SEO description is already the summary
// line); id and blockName are the editor-only fields payload adds to every block
const SKIPPED_NAMES = new Set(['slug', 'meta', 'id', 'blockName'])
// link targets, anchors, css hooks — values a reader would see as noise, not copy
const NON_PROSE = /^(?:https?:\/\/|\/|#|mailto:|tel:)\S*$/

/**
 * Walks a document by its field schema and emits the human-facing copy as markdown: text and
 * textarea values as paragraphs, rich text through `richTextToMarkdown`, and blocks, arrays,
 * groups, rows, collapsibles and tabs recursively. Relationships, uploads, selects, numbers,
 * dates and other non-prose fields are left out.
 */
export function fieldsToMarkdown(args: FieldsToMarkdownArgs): string {
  return walkFields(args.fields, args.data, args, { root: args.data }).filter(Boolean).join('\n\n')
}

// `custom: { '@justanarthur/payload-www': { markdown: false } }` on a field or block keeps it out:
// icon names, mock UI labels and other text that is no copy
function optedOut(config: { custom?: Record<string, unknown> } | undefined) {
  const own = config?.custom?.['@justanarthur/payload-www'] as { markdown?: boolean } | undefined
  return own?.markdown === false
}

type WalkContext = { root: unknown; blockData?: unknown }

// a field the editor hides for this data (admin.condition) may still hold a stale value
function hiddenByCondition(field: Field, data: Record<string, unknown>, ctx: WalkContext) {
  const condition = (field.admin as { condition?: Function } | undefined)?.condition
  if (typeof condition !== 'function') return false
  try {
    return !condition(ctx.root, data, { blockData: ctx.blockData, operation: 'update', path: [], user: null })
  } catch {
    return false
  }
}

function isLeftOut(field: Field, data: Record<string, unknown>, ctx: WalkContext) {
  const admin = field.admin as { hidden?: boolean; disabled?: boolean } | undefined
  return ('hidden' in field && field.hidden)
    || admin?.hidden || admin?.disabled
    || ('name' in field && SKIPPED_NAMES.has(field.name))
    || optedOut(field as { custom?: Record<string, unknown> })
    || hiddenByCondition(field, data, ctx)
}

function walkFields(fields: Field[], data: unknown, args: FieldsToMarkdownArgs, ctx: WalkContext): string[] {
  if (!data || typeof data !== 'object') return []
  const record = data as Record<string, unknown>

  return fields.flatMap((field): string[] => {
    if (isLeftOut(field, record, ctx)) return []

    switch (field.type) {
      case 'text':
      case 'textarea': {
        const value = record[field.name]
        const values = Array.isArray(value) ? value : [value]
        return values
          .filter((v): v is string => typeof v === 'string')
          .map(v => v.trim())
          .filter(v => v && !NON_PROSE.test(v))
      }
      case 'richText': {
        const value = record[field.name]
        if (!value || typeof value !== 'object') return []
        return [args.richTextToMarkdown({ field, data: value }).trim()]
      }
      case 'group':
        if (isLinkGroup(field)) return linkToMarkdown(record[(field as { name: string }).name], args.resolveLink)
        return 'name' in field && field.name
          ? walkFields(field.fields, record[field.name], args, ctx)
          : walkFields(field.fields, record, args, ctx)
      case 'row':
      case 'collapsible':
        return walkFields(field.fields, record, args, ctx)
      case 'tabs':
        return field.tabs.flatMap(tab =>
          'name' in tab && tab.name
            ? walkFields(tab.fields, record[tab.name], args, ctx)
            : walkFields(tab.fields, record, args, ctx))
      case 'array': {
        const rows = record[field.name]
        return Array.isArray(rows)
          ? rows.flatMap(row => isLinkRow(field.fields, row, ctx)
            ? linkToMarkdown(row, args.resolveLink)
            : walkFields(field.fields, row, args, ctx))
          : []
      }
      case 'blocks': {
        const rows = record[field.name]
        if (!Array.isArray(rows)) return []
        const configs = [...(field.blocks ?? []), ...(field.blockReferences ?? [])]
          .map(block => typeof block === 'string' ? args.blocks?.find(b => b.slug === block) : block)
        return rows.flatMap((row): string[] => {
          if (!row || typeof row !== 'object' || typeof row.blockType !== 'string') return []
          const custom = args.serializeBlock?.(row as LlmsBlockData)
          if (custom !== undefined) return [custom.trim()]
          const block = configs.find(b => b?.slug === row.blockType)
          if (optedOut(block)) return []
          return block ? [walkFields(block.fields, row, args, { ...ctx, blockData: row }).filter(Boolean).join('\n\n')] : []
        })
      }
      default:
        return []
    }
  })
}

// the shape `link()` builds: a named group with a label and a custom url or an internal reference
function isLinkGroup(field: Field): boolean {
  if (!('name' in field) || !field.name || field.type !== 'group') return false
  const names = new Set(flatNames(field.fields))
  return names.has('label') && (names.has('url') || names.has('reference'))
}

const LINK_FIELDS = new Set(['type', 'newTab', 'reference', 'url', 'label', 'appearance'])

// an array row that is a link itself, `{ label, url }` or the fields of `link()` without their group.
// A row with any other field (a card with a text) is copy that happens to have a target
function isLinkRow(fields: Field[], row: unknown, ctx: WalkContext): boolean {
  if (!row || typeof row !== 'object') return false
  const shown = (list: Field[]): Field[] => list
    .filter(field => !isLeftOut(field, row as Record<string, unknown>, ctx))
    .flatMap(field => field.type === 'row' || field.type === 'collapsible' ? shown(field.fields) : [field])
  const names = new Set(shown(fields).map(field => 'name' in field ? field.name : undefined))
  return names.has('label') && (names.has('url') || names.has('reference'))
    && [...names].every(name => name !== undefined && LINK_FIELDS.has(name))
}

function flatNames(fields: Field[]): string[] {
  return fields.flatMap(field =>
    'name' in field && field.name ? [field.name]
      : field.type === 'row' || field.type === 'collapsible' ? flatNames(field.fields)
        : [])
}

const linkText = (value: string) => value.replace(/\s+/g, ' ').trim().replace(/([[\]])/g, '\\$1')

function linkToMarkdown(value: unknown, resolveLink: ResolveLink | undefined): string[] {
  if (!value || typeof value !== 'object') return []
  const link = value as Record<string, unknown>
  const label = typeof link.label === 'string' ? link.label.trim() : ''
  if (!label) return []
  const href = resolveLink?.(link)
  return [href ? `[${linkText(label)}](${href.replace(/[\s()]/g, encodeURIComponent)})` : label]
}

type LexicalNode = { type?: string; text?: string; children?: LexicalNode[] }

/** Last-resort rich text reader: the text of every node, one paragraph per top-level node. Blocks are left out. */
export function lexicalToPlainText(data: unknown): string {
  const root = (data as { root?: LexicalNode } | null)?.root
  const text = (node: LexicalNode): string =>
    node.type === 'block' || node.type === 'inlineBlock'
      ? ''
      : (node.text ?? '') + (node.children ?? []).map(text).join(node.type === 'list' ? '\n' : '')
  return (root?.children ?? []).map(text).map(s => s.trim()).filter(Boolean).join('\n\n')
}
