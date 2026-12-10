import type { GuideCalloutProps } from '@justanarthur/payload-plugin-guide/types'

const LABEL: Record<GuideCalloutProps['tone'], string> = { tip: 'Tip', info: 'Note', warning: 'Careful' }

/** A host override of the guide's Callout primitive: same props, the demo's own look. */
export const Callout = ({ tone, title, children }: GuideCalloutProps) => (
  <aside
    data-demo-callout={tone}
    role="note"
    style={{
      borderLeft: `4px solid ${tone === 'warning' ? '#e11d48' : 'var(--brand)'}`,
      background: 'var(--muted)',
      borderRadius: 4,
      padding: '12px 16px'
    }}
  >
    <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
      {LABEL[tone]}{title ? ` · ${title}` : ''}
    </p>
    <div style={{ marginTop: 6 }}>{children}</div>
  </aside>
)
