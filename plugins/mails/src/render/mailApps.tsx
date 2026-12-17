import type { Theme } from './primitives'

/** The mail's width in pixels. Outlook on Windows does not know `max-width`, so it gets a table of this width. */
export const WIDTH = 560

// React writes no comments, so these stand where one goes. A text in a mail is escaped and cannot look like them
const GHOST_START = 'm-ghost-start'
const GHOST_END = 'm-ghost-end'

export const GhostStart = () => <i className={GHOST_START} />
export const GhostEnd = () => <i className={GHOST_END} />

/** After the preview line, so that an inbox does not go on with the first words of the mail. */
export const PREVIEW_FILLER = '͏‌ '.repeat(90)

/** Outlook shows Times New Roman when it does not have the first font of a list. */
const officeFont = (stack: string) => {
  const last = stack.split(',').at(-1)?.trim().toLowerCase()
  if (last === 'serif') return 'Georgia,serif'
  return last === 'monospace' ? "'Courier New',monospace" : 'Arial,sans-serif'
}

/** Puts in what only Outlook on Windows reads. It lays mails out with Word. */
export const addOutlook = (html: string, { body, heading }: Theme): string => {
  const fonts = `<!--[if mso]><style>td,div,p,li,a,span,strong,em,u{font-family:${officeFont(body)}!important}`
    + `h1,h2,h1 a,h2 a{font-family:${officeFont(heading)}!important}</style><![endif]-->`
  const table = `<table role="presentation" width="${WIDTH}" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td>`
  return html
    .replace('</head>', () => `${fonts}</head>`)
    .replace(`<i class="${GHOST_START}"></i>`, `<!--[if mso]>${table}<![endif]-->`)
    .replace(`<i class="${GHOST_END}"></i>`, '<!--[if mso]></td></tr></table><![endif]-->')
}
