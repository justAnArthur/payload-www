/** nodes that only hold other nodes or text; empty, they carry nothing */
const CONTAINERS = new Set([
  // lexical
  'root', 'paragraph', 'heading', 'quote', 'list', 'listitem', 'link', 'autolink', 'linebreak', 'tab',
  // slate
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'indent'
])

/**
 * a rich text tree with any content: visible text, or a node that is content in itself (an image,
 * a block, a relationship, a horizontal rule…). an empty root or empty paragraphs are not content.
 */
export const richTextIsSet = (value: unknown): boolean => {
  if (typeof value === 'string') return value.trim().length > 0
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.some(richTextIsSet)

  const node = value as Record<string, unknown>
  if ('root' in node) return richTextIsSet(node.root)
  if (typeof node.text === 'string') return node.text.trim().length > 0
  if (Array.isArray(node.children) && node.children.some(richTextIsSet)) return true

  // slate paragraphs carry no type
  return typeof node.type === 'string' && !CONTAINERS.has(node.type)
}
