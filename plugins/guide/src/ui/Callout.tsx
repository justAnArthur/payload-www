import type { GuideCalloutProps, GuideCalloutTone } from '../types'

// Literal tables: UnoCSS only generates the classes it can read whole.
const TONE: Record<GuideCalloutTone, { box: string; icon: string; glyph: string }> = {
  tip: { box: 'border-status-success/35 bg-status-success/8', icon: 'bg-status-success text-white', glyph: '✓' },
  info: { box: 'border-status-info/35 bg-status-info/8', icon: 'bg-status-info text-white', glyph: 'i' },
  warning: { box: 'border-status-warning/45 bg-status-warning/10', icon: 'bg-status-warning text-black', glyph: '!' }
}

export const Callout = ({ tone, title, children }: GuideCalloutProps) => {
  const style = TONE[tone]
  return (
    <aside className={`flex gap-3 rounded-[var(--guide-radius)] border px-4 py-3 ${style.box}`} role="note">
      <span aria-hidden className={`mt-[3px] grid size-5 shrink-0 place-items-center rounded-full text-[12px] font-bold leading-none ${style.icon}`}>
        {style.glyph}
      </span>
      <div className="min-w-0 [&>p]:m-0 [&>p+p]:mt-2">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </aside>
  )
}
