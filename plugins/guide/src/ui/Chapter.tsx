import type { GuideChapterProps } from '../types'

export const Chapter = ({ id, title, index, children }: GuideChapterProps) => (
  <section aria-labelledby={`${id}-title`} className="scroll-mt-[calc(var(--app-header-height,56px)+24px)]" id={id}>
    <h2 className="m-0 mb-5 flex items-baseline gap-3 text-[26px] leading-[1.25] font-semibold tracking-[-0.015em] text-modo-foreground" id={`${id}-title`}>
      <span aria-hidden className="text-[15px] tabular-nums font-medium text-modo-brand">{String(index).padStart(2, '0')}</span>
      <a className="text-inherit no-underline hover:underline decoration-modo-border underline-offset-4" href={`#${id}`}>{title}</a>
    </h2>
    <div className="guide-prose flex max-w-[70ch] flex-col gap-4 text-[15px] leading-[1.7] text-modo-foreground">{children}</div>
  </section>
)
