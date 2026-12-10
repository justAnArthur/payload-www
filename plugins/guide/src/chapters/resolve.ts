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

type Placed = ResolvedChapter & { shown: boolean }

const insert = (list: Placed[], chapter: Placed, position: GuideChapter['position']) => {
  if (!position || position === 'end') return [...list, chapter]
  if (position === 'start') return [chapter, ...list]

  const anchor = 'before' in position ? position.before : position.after
  const at = list.findIndex(({ id }) => id === anchor)
  // resolveOptions checks anchors at startup; this only guards a call that skipped it
  if (at < 0) throw new Error(`@justanarthur/payload-plugin-guide: chapter "${chapter.id}" is positioned relative to unknown chapter "${anchor}".`)
  const index = 'before' in position ? at : at + 1
  return [...list.slice(0, index), chapter, ...list.slice(index)]
}

/**
 * The chapters in page order: built-ins that are on (by option, else by `appliesTo`), host chapters
 * with a built-in's id swapped in at its place, and the remaining host chapters inserted at their
 * `position`, in the order given.
 *
 * Positions are taken among all built-in chapters, shown or not, so a chapter placed after one that
 * this site or reader doesn't get still lands in the same spot. Ids and anchors are checked by
 * `resolveOptions`.
 */
export const resolveChapters = (
  builtIns: BuiltInChapter[],
  options: Pick<GuideOptions, 'builtInChapters' | 'chapters'>,
  site: SiteInfo
): ResolvedChapter[] => {
  const hostChapters = options.chapters ?? []
  const builtInIds = new Set<string>(builtIns.map(({ id }) => id))
  const replacements = new Map(hostChapters.filter(({ id }) => builtInIds.has(id)).map((chapter) => [chapter.id, chapter]))

  let list: Placed[] = []
  const moved: Placed[] = []
  const movedPositions = new Map<string, GuideChapter['position']>()

  for (const builtIn of builtIns) {
    // a replacement for a chapter that is turned off stays off
    const shown = options.builtInChapters?.[builtIn.id] ?? (builtIn.appliesTo?.(site) ?? true)
    const replacement = replacements.get(builtIn.id)
    const chapter = replacement ?? builtIn
    const placed = { id: chapter.id, title: chapter.title, content: chapter.content, builtIn: !replacement, shown }
    if (replacement?.position) {
      moved.push(placed)
      movedPositions.set(placed.id, replacement.position)
    } else {
      list.push(placed)
    }
  }

  for (const chapter of moved) list = insert(list, chapter, movedPositions.get(chapter.id))
  for (const chapter of hostChapters.filter(({ id }) => !builtInIds.has(id))) {
    list = insert(list, { id: chapter.id, title: chapter.title, content: chapter.content, builtIn: false, shown: true }, chapter.position)
  }

  return list.filter(({ shown }) => shown).map(({ shown: _shown, ...chapter }) => chapter)
}
