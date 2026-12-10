import type { Field } from 'payload'

type TraverseRichTextParams = {
  /** queues `siblingData[attribute]` for translation; a field skipped with `custom.translator.skip` is ignored */
  onText: (siblingData: Record<string, unknown>, attribute?: string) => void
  root: Record<string, unknown>
  siblingData?: Record<string, unknown>
  /**
   * the fields of a block or inline block node (`siblingData.fields`), as the lexical editor
   * declares them; undefined for other nodes and editors without a sub-field schema
   */
  fields?: Field[]
}

export const traverseRichText = ({
                                   onText,
                                   root,
                                   siblingData,

                                   additionalTraverseRichText,
                                   fieldsOf
                                 }: Omit<TraverseRichTextParams, 'fields'> & {
  additionalTraverseRichText: ((args: TraverseRichTextParams) => void) | undefined
  fieldsOf?: (node: Record<string, unknown>) => Field[] | undefined
}) => {
  siblingData = siblingData ?? root

  if (typeof siblingData.text === 'string' && siblingData.text.trim()) {
    onText(siblingData)
  }

  // block and inline block nodes carry their own fields; the host decides what to translate
  if (!('text' in siblingData)) {
    additionalTraverseRichText?.({ onText, root, siblingData, fields: fieldsOf?.(siblingData) })
  }

  if (Array.isArray(siblingData.children)) {
    for (const child of siblingData.children) {
      if (child && typeof child === 'object')
        traverseRichText({
          onText,
          root,
          siblingData: child as Record<string, unknown>,
          additionalTraverseRichText,
          fieldsOf
        })
    }
  }
}
