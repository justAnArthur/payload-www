import type { ReactNode } from 'react'

import type { Interpolator } from '../variables'
import { WIDTH } from './mailApps'
import { Table, type Theme } from './primitives'

export type HeroBlock = {
  alt?: string
  link?: string | null
  hasScore?: boolean | null
  label?: string
  score?: string
  of?: string
  site?: string
  note?: string
  max?: number | null
}

type Args = {
  interpolate: Interpolator
  theme: Theme
  where: string
  /** The address of the picture. */
  src: string
  forText: boolean
}

/** How much of the strip is full, in percent. `undefined` when there is no score to show yet. */
const fillOf = (score: string, max: number, { interpolate, where }: Args): number | undefined => {
  // empty, or a placeholder that is left: reported already, or open in the preview of a design
  if (!score || score.includes('{{')) return undefined
  const value = /^\d+(?:[.,]\d+)?$/.test(score) ? Number(score.replace(',', '.')) : NaN
  if (value <= max) return Math.round((value / max) * 100)
  interpolate.problems.push(`${where}, score: "${score}" is not a number from 0 to ${max}, which the strip under it needs.`)
  return undefined
}

const Strip = ({ fill, colors }: { fill: number; colors: Theme['colors'] }) => {
  const cell = (width: number, color: string) => (
    <td
      width={`${width}%`}
      height={6}
      style={{ width: `${width}%`, height: 6, fontSize: 0, lineHeight: 0, backgroundColor: color }}
    >
      &nbsp;
    </td>
  )
  return (
    <Table style={{ marginTop: 14 }}>
      <tr>
        {fill > 0 && cell(fill, colors.barAccent)}
        {fill < 100 && cell(100 - fill, colors.barTrack)}
      </tr>
    </Table>
  )
}

/**
 * The top of the card, as rows of its table: a picture from edge to edge and, right under it, the score. The score is
 * text, so it shows while a mail program blocks pictures.
 */
export const renderHero = (block: HeroBlock, args: Args): ReactNode => {
  const { interpolate, theme: { body, colors }, where, src, forText } = args
  const alt = interpolate.text(block.alt, `${where}, alternative text`)
  const link = block.link?.trim() ? interpolate.url(block.link, `${where}, link`) : undefined

  const hasScore = block.hasScore !== false
  const label = hasScore ? interpolate.text(block.label, `${where}, label`) : ''
  // the sample of a score is a score, so that the strip has something to show
  const sampleScore = hasScore && interpolate.sampled(block.score) && String(Math.round((block.max || 100) * 0.72))
  const filled = hasScore ? interpolate.text(block.score, `${where}, score`).trim() : ''
  const score = sampleScore || filled
  const of = hasScore ? interpolate.text(block.of, `${where}, "of"`) : ''
  const site = hasScore ? interpolate.optional(block.site, `${where}, site`) : ''
  const note = hasScore ? interpolate.optional(block.note, `${where}, note`) : ''
  const fill = hasScore && block.max ? fillOf(score, block.max, args) : undefined

  if (forText) return hasScore ? <p>{`${label}: ${score} ${of}${site && ` (${site})`}${note && `. ${note}`}`}</p> : null

  const border = `1px solid ${colors.border}`
  const picture = (
    <img
      src={src || undefined}
      alt={alt}
      // without the two borders
      width={WIDTH - 2}
      style={{
        display: 'block', width: '100%', height: 'auto', border: 0, borderRadius: '4px 4px 0 0',
        // for the alternative text, while the picture is blocked
        backgroundColor: colors.background, fontFamily: body, fontSize: 13, lineHeight: '24px', color: colors.muted
      }}
    />
  )
  return (
    <>
      <tr>
        <td
          style={{
            borderTop: border, borderLeft: border, borderRight: border, borderRadius: '4px 4px 0 0',
            backgroundColor: colors.card, fontSize: 0, lineHeight: 0
          }}
        >
          {link ? <a href={link} style={{ display: 'block', textDecoration: 'none' }}>{picture}</a> : picture}
        </td>
      </tr>
      {hasScore && (
        <tr>
          <td className="m-bar" style={{ backgroundColor: colors.bar, padding: '22px 40px 26px' }}>
            <Table>
              <tr>
                <td valign="bottom" style={{ fontFamily: body, fontSize: 13, lineHeight: '18px', color: colors.barMuted }}>
                  {label}
                  <div
                    style={{
                      fontSize: 60, lineHeight: '64px', fontWeight: 600, letterSpacing: -2, color: colors.barText,
                      // the other cell gives way
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {score}
                    <span style={{ fontSize: 15, fontWeight: 400, letterSpacing: 0, color: colors.barMuted, whiteSpace: 'normal' }}>&nbsp; {of}</span>
                  </div>
                </td>
                {(site || note) && (
                  <td
                    align="right"
                    valign="bottom"
                    style={{
                      paddingBottom: 8, fontFamily: body, fontSize: 15, lineHeight: '22px', color: colors.barText,
                      overflowWrap: 'anywhere'
                    }}
                  >
                    {site && <strong style={{ fontWeight: 600 }}>{site}</strong>}
                    {site && note && <br />}
                    {note && <span style={{ color: colors.barAccent }}>{note}</span>}
                  </td>
                )}
              </tr>
            </Table>
            {Boolean(block.max) && <Strip colors={colors} fill={fill ?? 0} />}
          </td>
        </tr>
      )}
    </>
  )
}
