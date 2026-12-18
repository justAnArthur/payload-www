import { render } from '@react-email/render'
import { type CSSProperties, Fragment, type ReactNode } from 'react'

import { MAX_IMAGES } from '../constants'
import type { Brand, DocID, FindingRow, KeyValueRow, Labels, MailKind, Sender } from '../types'
import { createInterpolator, type Interpolator, type Sample, type Scope } from '../variables'
import { type HeroBlock, renderHero } from './hero'
import { renderInlineLinks } from './inlineLinks'
import { addOutlook, GhostEnd, GhostStart, PREVIEW_FILLER, WIDTH } from './mailApps'
import { cellWidth, createTheme, Panels, Table, type Theme } from './primitives'
import { renderRichText, type RichText } from './richText'
import { linkSiteNames } from './siteNames'

type MailBlock = { blockType: string } & Record<string, unknown>

/** A mail document in one language, as saved or as it stands in the edit form. */
export type MailDesign = {
  kind?: MailKind | null
  subject?: string | null
  preheader?: string | null
  blocks?: MailBlock[] | null
}

export type RenderMailArgs = {
  mail: MailDesign
  kind: MailKind
  language: string
  brand: Brand
  labels: Labels
  contact?: Scope['contact']
  values: KeyValueRow[]
  findings: FindingRow[]
  sender?: Sender['from']
  optOutUrl: string
  /** Absolute URL of a picked file, or `null` when it is gone. */
  mediaUrl: (id: DocID) => Promise<string | null>
  /** A preview without a contact: values that a message will bring are listed in `open`, not as problems. */
  design?: boolean
  /** With `design`: fills those values with samples, so that the preview looks like a mail. */
  sample?: Sample
}

export type RenderedMail = {
  subject: string
  html: string
  text: string
  problems: string[]
  open: string[]
  /** The addresses of its images. */
  images: string[]
}

type BlockContext = {
  interpolate: Interpolator
  theme: Theme
  labels: Labels
  findings: FindingRow[]
  mediaUrl: RenderMailArgs['mediaUrl']
  images: Set<string>
  /** The text version has no layout, so what only makes sense in columns is written differently. */
  forText: boolean
  /** How wide the content is on a computer, in pixels. */
  room: number
}

/** The card without its padding and borders. */
const CARD_ROOM = WIDTH - 2 * 40 - 2

type StatItem = { label?: string; note?: string; value?: string; unit?: string }

const HeadingBlock = (block: MailBlock, { interpolate, theme }: BlockContext, where: string) => {
  const large = block.level !== 'h2'
  const Tag = large ? 'h1' : 'h2'
  const eyebrow = interpolate.optional(block.eyebrow as string, `${where}, eyebrow`)

  return (
    <>
      {eyebrow && (
        <p style={{ margin: 0, fontFamily: theme.body, fontSize: 14, lineHeight: '20px', color: theme.colors.accent }}>
          {eyebrow}
        </p>
      )}
      <Tag
        className={large ? 'm-h1' : undefined}
        style={{
          margin: large ? '14px 0 4px' : '32px 0 4px',
          fontFamily: theme.heading,
          fontWeight: 400,
          fontSize: large ? 40 : 26,
          lineHeight: large ? '45px' : '32px',
          color: theme.colors.text
        }}
      >
        {interpolate.text(block.text as string, where)}
      </Tag>
    </>
  )
}

const ButtonBlock = (block: MailBlock, { interpolate, theme: { body, colors } }: BlockContext, where: string) => (
  <Table style={{ marginTop: 24 }}>
    <tr>
      {/* Outlook does not know the padding of a link, so it gets it from the cell */}
      <td align="center" style={{ backgroundColor: colors.button, borderRadius: 999, msoPaddingAlt: '15px 20px' } as CSSProperties}>
        <a
          href={interpolate.url(block.url as string, `${where}, URL`)}
          style={{
            display: 'block',
            padding: '15px 20px',
            fontFamily: body,
            fontSize: 15,
            lineHeight: '20px',
            color: colors.buttonText,
            textDecoration: 'none'
          }}
        >
          {interpolate.text(block.label as string, `${where}, label`)}
        </a>
      </td>
    </tr>
  </Table>
)

const SAMPLE_PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1116" height="600" viewBox="0 0 1116 600">'
  + '<rect width="1116" height="600" fill="#d9ded6"/><rect x="72" y="72" width="420" height="36" rx="6" fill="#bcc4b8"/>'
  + '<rect x="72" y="200" width="760" height="72" rx="8" fill="#bcc4b8"/><rect x="72" y="300" width="560" height="72" rx="8" fill="#bcc4b8"/>'
  + '<text x="1044" y="556" text-anchor="end" font-family="Arial, sans-serif" font-size="30" fill="#6b7468">Sample picture</text></svg>'
)}`

/** The address of a picked file or a link, which is then one of the mail's images. */
const imageSource = async (block: MailBlock, { interpolate, mediaUrl, images }: BlockContext, where: string) => {
  const media = block.media as DocID | { id: DocID } | null | undefined
  const id = media && typeof media === 'object' ? media.id : media
  const picked = id ? await mediaUrl(id) : null
  if (id && !picked) interpolate.problems.push(`${where}: the file does not exist any more.`)

  // a picture that each message brings: a drawing in its place, which nobody has to fetch
  if (!picked && interpolate.sampled(block.url as string)) {
    interpolate.url(block.url as string, `${where}, URL`)
    return SAMPLE_PICTURE
  }
  const src = picked ?? interpolate.url(block.url as string, `${where}, URL`)
  if (src) images.add(src)
  return src
}

const ImageBlock = async (block: MailBlock, context: BlockContext, where: string) => {
  const { interpolate, room } = context
  const width = block.width as number | undefined
  const src = await imageSource(block, context, where)

  return (
    <img
      src={src || undefined}
      alt={interpolate.text(block.alt as string, `${where}, alternative text`)}
      // only Outlook goes by this; it would show a large file in its own size
      width={Math.min(width || room, room)}
      style={{ display: 'block', width: width || '100%', maxWidth: '100%', height: 'auto', border: 0, marginTop: 24 }}
    />
  )
}

const StatsBlock = (block: MailBlock, { interpolate, theme: { body, colors }, forText }: BlockContext, where: string) => {
  const items = ((block.items as StatItem[] | undefined) ?? []).map((item, index) => {
    const place = `${where}, panel ${index + 1}`
    return {
      label: interpolate.text(item.label, `${place}, label`),
      note: interpolate.optional(item.note, `${place}, note`),
      value: interpolate.text(item.value, `${place}, value`),
      unit: interpolate.optional(item.unit, `${place}, unit`)
    }
  })
  if (items.length === 0) interpolate.problems.push(`${where}: there is no panel.`)

  if (forText) {
    return items.map(({ label, note, value, unit }, index) => (
      <p key={index}>{`${label}: ${value}${unit && ` ${unit}`}${note && ` (${note})`}`}</p>
    ))
  }

  const line = { margin: 0, fontFamily: body, lineHeight: '20px' }
  return (
    <Panels
      style={{ backgroundColor: colors.background, border: `1px solid ${colors.border}`, borderRadius: 12, padding: 20 }}
      cells={items.map(({ label, note, value, unit }, index) => (
        <Fragment key={index}>
          <p style={{ ...line, fontSize: 14, color: colors.text }}>{label}</p>
          {note && <p style={{ ...line, fontSize: 13, color: colors.muted }}>{note}</p>}
          <p style={{ margin: '8px 0 0', fontFamily: body, fontSize: 34, lineHeight: '44px', color: colors.text }}>
            {value}
            {unit && <span style={{ fontSize: 13, color: colors.muted }}> {unit}</span>}
          </p>
        </Fragment>
      ))}
    />
  )
}

const FindingsBlock = (block: MailBlock, context: BlockContext, where: string) => {
  const { interpolate, theme: { body, colors }, labels, forText } = context
  const ownItems = block.from === 'mail'
  const rows = (ownItems ? (block.items as FindingRow[] | undefined) : context.findings) ?? []
  if (rows.length === 0) {
    interpolate.problems.push(`${where}: ${ownItems ? 'there is no finding.' : 'the message has no findings.'}`)
  }

  const items = rows.map((row, index) => {
    const place = `${where}, finding ${index + 1}`
    // what a message claims about its contact names the source, unless somebody said that this one needs none; a list
    // that is the same for all may go without
    const unsourced = ownItems ? !row.sourceName?.trim() && !row.sourceUrl?.trim() : row.withoutSource === true
    return {
      title: interpolate.text(row.title, `${place}, title`),
      observed: renderInlineLinks(row.observed, { interpolate, where: `${place}, what was observed`, color: colors.accent }),
      source: unsourced ? null : (
        <>
          <br />
          <a href={interpolate.url(row.sourceUrl, `${place}, source URL`)} style={{ color: colors.accent }}>
            {`${labels.source}: ${interpolate.text(row.sourceName, `${place}, source name`)}`}
          </a>
        </>
      )
    }
  })

  if (forText) {
    return items.map(({ title, observed, source }, index) => (
      <p key={index}>{`${index + 1}. ${title}`}<br />{observed}{source}</p>
    ))
  }

  const text = { margin: 0, fontFamily: body, fontSize: 15, lineHeight: '23px' }
  return (
    <Table style={{ marginTop: 8 }}>
      {items.map(({ title, observed, source }, index) => {
        const cell = {
          padding: '18px 0',
          borderBottom: index < items.length - 1 ? `1px solid ${colors.border}` : undefined
        }
        return (
          <tr key={index}>
            <td width={36} valign="top" style={{ ...text, ...cell, color: colors.accent, fontWeight: 600 }}>{index + 1}</td>
            <td valign="top" style={cell}>
              <p style={{ ...text, color: colors.text, fontWeight: 600 }}>{title}</p>
              <p style={{ ...text, color: colors.muted, paddingTop: 3 }}>{observed}{source}</p>
            </td>
          </tr>
        )
      })}
    </Table>
  )
}

const BLOCK_NAMES: Record<string, string> = {
  mailHero: 'Hero',
  mailHeading: 'Heading',
  mailText: 'Text',
  mailButton: 'Button',
  mailImage: 'Image',
  mailColumns: 'Columns',
  mailStats: 'Stat panels',
  mailFindings: 'Findings',
  mailDivider: 'Divider',
  mailFooter: 'Footer text'
}

const renderBlocks = (blocks: MailBlock[], context: BlockContext, { inside = '', first = 1 } = {}): Promise<ReactNode[]> =>
  Promise.all(
    blocks.map(async (block, index) => {
      const where = `${inside}${BLOCK_NAMES[block.blockType] ?? block.blockType} (block ${index + first})`
      return <Fragment key={index}>{await renderBlock(block, context, where)}</Fragment>
    })
  )

const renderBlock = async (block: MailBlock, context: BlockContext, where: string): Promise<ReactNode> => {
  const { interpolate, theme } = context

  switch (block.blockType) {
    case 'mailHeading':
      return HeadingBlock(block, context, where)
    case 'mailText':
      return renderRichText(block.content as RichText, { interpolate, theme, where, size: 'body' })
    case 'mailFooter':
      return renderRichText(block.content as RichText, { interpolate, theme, where, size: 'small' })
    case 'mailButton':
      return ButtonBlock(block, context, where)
    case 'mailImage':
      return ImageBlock(block, context, where)
    case 'mailStats':
      return StatsBlock(block, context, where)
    case 'mailFindings':
      return FindingsBlock(block, context, where)
    case 'mailDivider':
      return context.forText ? null : <hr style={{ margin: '32px 0 0', border: 0, borderTop: `1px solid ${theme.colors.border}` }} />
    case 'mailColumns': {
      const columns = (block.columns as { blocks?: MailBlock[] }[] | undefined) ?? []
      const cells = await Promise.all(
        columns.map((column, index) => renderBlocks(
          column.blocks ?? [],
          { ...context, room: Math.floor((context.room * cellWidth(columns.length)) / 100) },
          { inside: `${where}, column ${index + 1}, ` }
        ))
      )
      return context.forText ? cells : <Panels cells={cells} />
    }
    case 'mailHero':
      interpolate.problems.push(`${where}: it has to be the first block of the mail, and there can be one.`)
      return null
    default:
      interpolate.problems.push(`${where}: mails cannot show this block.`)
      return null
  }
}

const PHONE_CSS = [
  '@media (max-width: 520px) {',
  '.m-card { padding: 28px 22px !important }',
  '.m-cell { display: block !important; width: auto !important }',
  '.m-gap { display: block !important; height: 10px !important; width: auto !important }',
  '.m-bar { padding: 18px 22px 22px !important }',
  '.m-h1 { font-size: 32px !important; line-height: 37px !important }',
  '}',
  // Apple Mail, where it makes links of dates and phone numbers all the same
  'a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important }'
].join('')

const BrandMark = ({ brand, theme }: { brand: Brand; theme: Theme }) => {
  const name = (
    <span style={{ fontFamily: theme.body, fontSize: 24, fontWeight: 600, color: theme.colors.text }}>{brand.name}</span>
  )
  const logo = brand.logo && (
    <img
      src={brand.logo.url}
      alt={brand.logo.alt}
      width={brand.logo.width}
      height={brand.logo.height}
      style={{ display: 'block', border: 0 }}
    />
  )
  const mark = logo && brand.logo?.withName ? (
    <Table width="auto">
      <tr>
        <td style={{ paddingRight: 8 }}>{logo}</td>
        <td>{name}</td>
      </tr>
    </Table>
  ) : logo ?? name
  return brand.websiteUrl ? <a href={brand.websiteUrl} style={{ textDecoration: 'none' }}>{mark}</a> : mark
}

const HERO_PLACE = 'Hero (block 1)'

/**
 * Renders a mail for one contact. The result always comes with its `problems`; a caller may only send
 * it when there are none.
 */
export const renderMail = async (args: RenderMailArgs): Promise<RenderedMail> => {
  const { mail, kind, brand, labels, optOutUrl, findings } = args
  const theme = createTheme(brand)
  const { colors, body } = theme
  const interpolate = createInterpolator({
    contact: args.contact,
    values: args.values,
    findingsCount: findings.length,
    sender: args.sender,
    brand
  }, { design: args.design, sample: args.sample })

  const subject = interpolate.text(mail.subject, 'Subject').trim()
  if (/[\r\n]/.test(subject)) interpolate.problems.push('Subject: it has a line break.')
  const preheader = interpolate.optional(mail.preheader, 'Preheader')

  const all = mail.blocks ?? []
  const footers = all.filter(({ blockType }) => blockType === 'mailFooter')
  const content = all.filter(({ blockType }) => blockType !== 'mailFooter')
  const hero = content[0]?.blockType === 'mailHero' ? content[0] : undefined
  const blocks = hero ? content.slice(1) : content
  if (blocks.length === 0) interpolate.problems.push('The mail has no content.')

  const privacyUrl = typeof brand.privacyUrl === 'string' ? brand.privacyUrl : brand.privacyUrl?.[args.language]
  const link = { color: colors.muted }
  const legal = { margin: 0, fontFamily: body, fontSize: 12, lineHeight: '19px', color: colors.muted }

  const images = new Set(brand.logo ? [brand.logo.url] : [])

  const createDocument = async (forText: boolean) => {
    const context: BlockContext = { interpolate, theme, labels, findings, mediaUrl: args.mediaUrl, images, forText, room: CARD_ROOM }
    const top = hero && renderHero(hero as HeroBlock, {
      interpolate, theme, forText, where: HERO_PLACE, src: await imageSource(hero, context, HERO_PLACE)
    })
    const cards = await renderBlocks(blocks, context, { first: hero ? 2 : 1 })
    const footer = await renderBlocks(footers, context)

    return (
      <html lang={args.language}>
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="color-scheme" content="light" />
          {/* Apple Mail: no links of its own, and no other size than the one given */}
          <meta name="format-detection" content="telephone=no,date=no,address=no,email=no" />
          <meta name="x-apple-disable-message-reformatting" />
          <title>{subject}</title>
          {brand.fonts?.cssUrl && <link rel="stylesheet" href={brand.fonts.cssUrl} />}
          <style dangerouslySetInnerHTML={{ __html: PHONE_CSS }} />
        </head>
        <body style={{ margin: 0, padding: 0, background: colors.background }}>
          {preheader && !forText && (
            <div style={{ display: 'none', maxHeight: 0, overflow: 'hidden', msoHide: 'all' } as CSSProperties}>
              {preheader + PREVIEW_FILLER}
            </div>
          )}
          <Table style={{ background: colors.background }}>
            <tr>
              <td align="center" style={{ padding: '28px 12px' }}>
                <GhostStart />
                <Table style={{ maxWidth: WIDTH, textAlign: 'left' }}>
                  <tr>
                    <td style={{ padding: '0 0 20px' }}>{!forText && <BrandMark brand={brand} theme={theme} />}</td>
                  </tr>
                  {!forText && top}
                  <tr>
                    <td
                      className="m-card"
                      style={{
                        background: colors.card,
                        border: `1px solid ${colors.border}`,
                        ...(hero && { borderTop: 0 }),
                        borderRadius: hero ? '0 0 4px 4px' : 4,
                        padding: 40,
                        // a long address must not make the mail wider than a phone
                        overflowWrap: 'anywhere'
                      }}
                    >
                      {forText && top}
                      {cards}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '20px 4px 0' }}>
                      {footer}
                      <p style={legal}>
                        {`${brand.company}, ${brand.postalAddress}`}
                        {privacyUrl && <>{'. '}<a href={privacyUrl} style={link}>{labels.privacy}</a></>}
                      </p>
                      {kind !== 'transactional' && (
                        <p style={legal}>
                          {labels.optOutHint} <a href={optOutUrl} style={link}>{labels.optOut}</a>
                        </p>
                      )}
                    </td>
                  </tr>
                </Table>
                <GhostEnd />
              </td>
            </tr>
          </Table>
        </body>
      </html>
    )
  }

  const written = await render(await createDocument(false))
  const html = addOutlook(linkSiteNames(written, [args.contact?.site, brand.websiteUrl], colors.text), theme)
  const text = await render(await createDocument(true), {
    plainText: true,
    htmlToTextOptions: {
      wordwrap: false,
      selectors: [
        { selector: 'img', format: 'skip' },
        { selector: 'a', options: { hideLinkHrefIfSameAsText: true, linkBrackets: ['(', ')'] } },
        ...['h1', 'h2'].map((selector) => ({ selector, options: { uppercase: false } }))
      ]
    }
  })

  if (images.size > MAX_IMAGES) {
    interpolate.problems.push(`The mail has ${images.size} images with the logo; at most ${MAX_IMAGES} are allowed.`)
  }

  return { subject, html, text, problems: [...new Set(interpolate.problems)], open: interpolate.open, images: [...images] }
}

/** Last check before an approval, on the result itself: who sends it and how to opt out must be in there. */
export const identityProblems = (
  { html, text }: Pick<RenderedMail, 'html' | 'text'>,
  { kind, brand, optOutUrl }: Pick<RenderMailArgs, 'kind' | 'brand' | 'optOutUrl'>
): string[] => {
  const problems: string[] = []
  for (const value of [brand.company, brand.postalAddress]) {
    // the text version has single spaces where the address has line breaks
    if (!text.includes(value.trim().replace(/\s+/g, ' '))) problems.push(`"${value}", who sends the mail, is missing in it.`)
  }
  if (kind !== 'transactional' && !(text.includes(optOutUrl) && html.includes(`href="${optOutUrl.replaceAll('&', '&amp;')}"`))) {
    problems.push('The opt-out link is missing in the mail.')
  }
  return problems
}
