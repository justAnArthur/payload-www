'use client'

import { useEffect, useState } from 'react'

/**
 * Scroll-spy for a table of contents: the id of the section being read, which is the last one whose
 * top has passed the upper third of the viewport, or the last section once the page is scrolled to
 * the bottom. Before the first scroll it is the first id.
 *
 * `ids` are element ids on the page (the guide's chapter ids). The setter marks an entry active
 * right away, e.g. on click, before the scroll catches up.
 */
export const useActiveId = (ids: readonly string[]): readonly [activeId: string | undefined, setActiveId: (id: string) => void] => {
  const [active, setActive] = useState<string | undefined>(ids[0])
  // ids by value, so a new array with the same ids doesn't re-subscribe
  const key = JSON.stringify(ids)

  useEffect(() => {
    const sections = (JSON.parse(key) as string[])
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null)
    if (sections.length === 0) return

    let frame = 0
    const update = () => {
      frame = 0
      const line = window.innerHeight / 3
      // at the bottom of the page the last chapter may never reach the line
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      let current = sections[0].id
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= line) current = section.id
      }
      setActive(atBottom ? sections[sections.length - 1].id : current)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [key])

  return [active, setActive] as const
}
