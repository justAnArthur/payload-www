'use client'

import { useEffect, useState } from 'react'

import type { GuideTocProps } from '../types'

/** Which chapter is being read: the last one whose top has passed the upper third of the viewport. */
const useActiveId = (ids: string[]) => {
  const [active, setActive] = useState(ids[0])

  useEffect(() => {
    const sections = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null)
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
  }, [ids.join('|')])

  return [active, setActive] as const
}

export const Toc = ({ title, items }: GuideTocProps) => {
  const [active, setActive] = useActiveId(items.map(({ id }) => id))

  return (
    <nav aria-label={title} className="flex flex-col gap-2">
      <p className="m-0 px-3 text-[12px] uppercase tracking-[0.06em] font-semibold text-muted-foreground">{title}</p>
      <ol className="m-0 flex list-none flex-col border-l border-border p-0">
        {items.map(({ id, title: itemTitle }) => {
          const current = id === active
          return (
            <li key={id}>
              <a
                aria-current={current ? 'location' : undefined}
                className={current
                  ? 'ml-[-1px] block border-l-2 border-brand py-[6px] pl-3 pr-2 text-[14px] leading-[1.4] font-medium text-foreground no-underline'
                  : 'ml-[-1px] block border-l-2 border-transparent py-[6px] pl-3 pr-2 text-[14px] leading-[1.4] text-muted-foreground no-underline hover:text-foreground'}
                href={`#${id}`}
                onClick={() => setActive(id)}
              >
                {itemTitle}
              </a>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
