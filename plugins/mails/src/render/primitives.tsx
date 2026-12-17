import type { CSSProperties, ReactNode } from 'react'

import type { Brand, BrandColors } from '../types'

const DEFAULT_COLORS: Omit<BrandColors, 'bar' | 'barText' | 'barMuted' | 'barAccent' | 'barTrack'> = {
  background: '#f4f4f5',
  card: '#ffffff',
  border: '#e4e4e7',
  text: '#18181b',
  muted: '#52525b',
  accent: '#1d4ed8',
  button: '#18181b',
  buttonText: '#ffffff'
}

const DEFAULT_FONT = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"

export type Theme = { colors: BrandColors; heading: string; body: string }

export const createTheme = ({ colors: own, fonts }: Brand): Theme => {
  const colors = { ...DEFAULT_COLORS, ...own }
  const barText = own?.barText ?? colors.buttonText
  return {
    // the score bar looks like the button, unless the brand says otherwise
    colors: { bar: colors.button, barMuted: barText, barAccent: barText, barTrack: colors.muted, ...colors, barText },
    heading: fonts?.heading ?? fonts?.body ?? DEFAULT_FONT,
    body: fonts?.body ?? DEFAULT_FONT
  }
}

/** Outlook on Windows lays out with Word, which only understands tables. */
export const Table = ({ children, style, width = '100%' }: {
  children: ReactNode
  style?: CSSProperties
  width?: string | number
}) => (
  <table role="presentation" width={width} cellPadding={0} cellSpacing={0} border={0} style={style}>
    <tbody>{children}</tbody>
  </table>
)

const GAP = 4
/** Width of one of `count` cells, in percent. */
export const cellWidth = (count: number) => Math.floor((100 - GAP * (count - 1)) / count)

/** Cells side by side that stack on a phone. */
export const Panels = ({ cells, style }: { cells: ReactNode[]; style?: CSSProperties }) => {
  const width = `${cellWidth(cells.length)}%`

  return (
    <Table style={{ marginTop: 24 }}>
      <tr>
        {cells.flatMap((cell, index) => [
          ...(index > 0
            ? [
                <td key={`gap-${index}`} className="m-gap" width={`${GAP}%`} style={{ width: `${GAP}%`, fontSize: 0 }}>
                  &nbsp;
                </td>
              ]
            : []),
          <td key={`cell-${index}`} className="m-cell" width={width} valign="top" style={{ width, ...style }}>
            {cell}
          </td>
        ])}
      </tr>
    </Table>
  )
}
