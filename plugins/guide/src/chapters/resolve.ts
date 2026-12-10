import type { BuiltInChapterId, GuideChapter, GuideOptions, Localized, SiteInfo } from '../types'

/** A built-in chapter as the view renders it: same shape as a host chapter, plus when it applies. */
export type BuiltInChapter = GuideChapter & {
  id: BuiltInChapterId
  /** Shown by default only when this holds for the site. Missing means always. */
  appliesTo?: (site: SiteInfo) => boolean
}

export type ResolvedChapter = {
  id: string
  title: Localized<string>
  content: GuideChapter['content']
  builtIn: boolean
}

const insert = (list: ResolvedChapter[], chapter: ResolvedChapter, position: GuideChapter['position']) => {
  if (!position || position === 'end') return [...list, chapter]
  if (position === 'start') return [chapter, ...list]

  const anchor = 'before' in position ? position.before : position.after
  const at = list.findIndex(({ id }) => id === anchor)
  if (at < 0) {
    throw new Error(
      `@justanarthur/payload-plugin-guide: chapter "${chapter.id}" is positioned relative to "${anchor}", ` +
      `which is not on the page (known: ${list.map(({ id }) => id).join(', ') || 'none'}).`
    )
  }
  const index = 'before' in position ? at : at + 1
  return [...list.slice(0, index), chapter, ...list.slice(index)]
}

/**
 * The chapters in page order: built-ins that are on (by option, else by `appliesTo`), host chapters
 * with a built-in's id swapped in at its place, and the remaining host chapters inserted at their
 * `position`, in the order given.
 */
export const resolveChapters = (
  builtIns: BuiltInChapter[],
  options: Pick<GuideOptions, 'builtInChapters' | 'chapters'>,
  site: SiteInfo
): ResolvedChapter[] => {
  const hostChapters = options.chapters ?? []
  const seen = new Set<string>()
  for (const { id } of hostChapters) {
    if (seen.has(id)) throw new Error(`@justanarthur/payload-plugin-guide: two chapters have the id "${id}".`)
    seen.add(id)
  }

  const builtInIds = new Set<string>(builtIns.map(({ id }) => id))
  const replacements = new Map(hostChapters.filter(({ id }) => builtInIds.has(id)).map((chapter) => [chapter.id, chapter]))

  let list: ResolvedChapter[] = []
  const movedReplacements: GuideChapter[] = []

  for (const builtIn of builtIns) {
    const enabled = options.builtInChapters?.[builtIn.id] ?? (builtIn.appliesTo?.(site) ?? true)
    if (!enabled) continue

    const replacement = replacements.get(builtIn.id)
    if (replacement?.position) {
      movedReplacements.push(replacement)
      continue
    }
    const chapter = replacement ?? builtIn
    list.push({ id: chapter.id, title: chapter.title, content: chapter.content, builtIn: !replacement })
  }

  // a replacement for a chapter that is turned off stays off
  const additions = [
    ...movedReplacements,
    ...hostChapters.filter(({ id }) => !builtInIds.has(id))
  ]
  for (const chapter of additions) {
    list = insert(list, { id: chapter.id, title: chapter.title, content: chapter.content, builtIn: false }, chapter.position)
  }

  return list
}
