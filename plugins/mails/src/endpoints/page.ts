export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)

/** A small page outside of the host's app. `body` is trusted HTML; escape what goes into it. */
export const page = ({ title, body, policy, language = 'en', status = 200 }: {
  title: string
  body: string
  policy: string
  language?: string
  status?: number
}) =>
  new Response(
    `<!doctype html><html lang="${escapeHtml(language)}"><head><meta charset="utf-8">`
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + `<title>${escapeHtml(title)}</title></head><body>${body}</body></html>`,
    {
      status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': policy,
        'cache-control': 'no-store',
        'referrer-policy': 'same-origin',
        'x-robots-tag': 'noindex'
      }
    }
  )
