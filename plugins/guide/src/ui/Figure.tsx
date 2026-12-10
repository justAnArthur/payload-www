import type { GuideFigureProps } from '../types'

export const Figure = ({ src, alt, caption, width, height }: GuideFigureProps) => (
  <figure className="m-0 my-2 flex flex-col gap-2">
    <a className="block overflow-hidden rounded-[var(--pg-radius)] border border-modo-border bg-modo-card" href={src} rel="noreferrer" target="_blank">
      <img alt={alt} className="block h-auto w-full" decoding="async" height={height} loading="lazy" src={src} width={width}/>
    </a>
    {caption && <figcaption className="text-[13px] leading-[1.5] text-modo-muted-foreground">{caption}</figcaption>}
  </figure>
)

/** Where a screenshot belongs but none is bundled yet: keeps the slot visible to whoever adds one. */
export const FigureSlot = ({ label, caption }: { label: string; caption?: string }) => (
  <figure className="m-0 my-2 flex flex-col gap-2">
    <div className="grid aspect-[16/9] place-items-center rounded-[var(--pg-radius)] border border-dashed border-modo-border bg-modo-muted text-[13px] text-modo-muted-foreground">
      {label}
    </div>
    {caption && <figcaption className="text-[13px] leading-[1.5] text-modo-muted-foreground">{caption}</figcaption>}
  </figure>
)
