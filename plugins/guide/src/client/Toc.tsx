'use client'

import type { GuideTocProps } from '../types'
import { useActiveId } from './useActiveId'

export const Toc = ({ title, items }: GuideTocProps) => {
  const [active, setActive] = useActiveId(items.map(({ id }) => id))

  return (
    <nav aria-label={title} className="flex flex-col gap-2">
      <p className="m-0 px-3 text-[12px] uppercase tracking-[0.06em] font-semibold text-modo-muted-foreground">{title}</p>
      <ol className="m-0 flex list-none flex-col border-l border-modo-border p-0">
        {items.map(({ id, title: itemTitle }) => {
          const current = id === active
          return (
            <li key={id}>
              <a
                aria-current={current ? 'location' : undefined}
                className={current
                  ? 'ml-[-1px] block border-l-2 border-modo-brand py-[6px] pl-3 pr-2 text-[14px] leading-[1.4] font-medium text-modo-foreground no-underline'
                  : 'ml-[-1px] block border-l-2 border-transparent py-[6px] pl-3 pr-2 text-[14px] leading-[1.4] text-modo-muted-foreground no-underline hover:text-modo-foreground'}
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
