import { render } from '@react-email/render'
import { Fragment, type ReactNode } from 'react'

import { MAX_IMAGES } from '../constants'
import type { Brand, DocID, FindingRow, KeyValueRow, Labels, MailKind, Sender } from '../types'
import { createInterpolator, type Interpolator, type Scope } from '../variables'
import { createTheme, Panels, Table, type Theme } from './primitives'
import { renderRichText, type RichText } from './richText'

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
}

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
      <td align="center" style={{ backgroundColor: colors.button, borderRadius: 999 }}>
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

const ImageBlock = async (block: MailBlock, { interpolate, mediaUrl, images }: BlockContext, where: string) => {
  const media = block.media as DocID | { id: DocID } | null | undefined
  const id = media && typeof media === 'object' ? media.id : media
  const picked = id ? await mediaUrl(id) : null
  if (id && !picked) interpolate.problems.push(`${where}: the file does not exist any more.`)

  const width = block.width as number | undefined
  const src = picked ?? interpolate.url(block.url as string, `${where}, URL`)
  if (src) images.add(src)

  return (
    <img
      src={src || undefined}
      alt={interpolate.text(block.alt as string, `${where}, alternative text`)}
      width={width || undefined}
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
    // what a message claims about its contact always names the source; a list that is the same for all may go without
    const unsourced = ownItems && !row.sourceName?.trim() && !row.sourceUrl?.trim()
    return {
      title: interpolate.text(row.title, `${place}, title`),
      observed: interpolate.text(row.observed, `${place}, what was observed`),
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

const renderBlocks = (blocks: MailBlock[], context: BlockContext, inside = ''): Promise<ReactNode[]> =>
  Promise.all(
    blocks.map(async (block, index) => {
      const where = `${inside}${BLOCK_NAMES[block.blockType] ?? block.blockType} (block ${index + 1})`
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
        columns.map((column, index) => renderBlocks(column.blocks ?? [], context, `${where}, column ${index + 1}, `))
      )
      return context.forText ? cells : <Panels cells={cells} />
    }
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
  '.m-h1 { font-size: 32px !important; line-height: 37px !important }',
  '}'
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
  }, { design: args.design })

  const subject = interpolate.text(mail.subject, 'Subject').trim()
  if (/[\r\n]/.test(subject)) interpolate.problems.push('Subject: it has a line break.')
  const preheader = interpolate.optional(mail.preheader, 'Preheader')

  const all = mail.blocks ?? []
  const footers = all.filter(({ blockType }) => blockType === 'mailFooter')
  const blocks = all.filter(({ blockType }) => blockType !== 'mailFooter')
  if (blocks.length === 0) interpolate.problems.push('The mail has no content.')

  const privacyUrl = typeof brand.privacyUrl === 'string' ? brand.privacyUrl : brand.privacyUrl?.[args.language]
  const link = { color: colors.muted }
  const legal = { margin: 0, fontFamily: body, fontSize: 12, lineHeight: '19px', color: colors.muted }

  const images = new Set(brand.logo ? [brand.logo.url] : [])

  const createDocument = async (forText: boolean) => {
    const context: BlockContext = { interpolate, theme, labels, findings, mediaUrl: args.mediaUrl, images, forText }
    const content = await renderBlocks(blocks, context)
    const footer = await renderBlocks(footers, context)

    return (
      <html lang={args.language}>
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="color-scheme" content="light" />
          <title>{subject}</title>
          {brand.fonts?.cssUrl && <link rel="stylesheet" href={brand.fonts.cssUrl} />}
          <style dangerouslySetInnerHTML={{ __html: PHONE_CSS }} />
        </head>
        <body style={{ margin: 0, padding: 0, background: colors.background }}>
          {preheader && !forText && (
            <div style={{ display: 'none', maxHeight: 0, overflow: 'hidden' }}>{preheader}</div>
          )}
          <Table style={{ background: colors.background }}>
            <tr>
              <td align="center" style={{ padding: '28px 12px' }}>
                <Table style={{ maxWidth: 560, textAlign: 'left' }}>
                  <tr>
                    <td style={{ padding: '0 0 20px' }}>{!forText && <BrandMark brand={brand} theme={theme} />}</td>
                  </tr>
                  <tr>
                    <td
                      className="m-card"
                      style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 4, padding: 40 }}
                    >
                      {content}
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
              </td>
            </tr>
          </Table>
        </body>
      </html>
    )
  }

  const html = await render(await createDocument(false))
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
