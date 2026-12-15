import type { CSSProperties, ReactNode } from 'react'

import type { Brand, BrandColors } from '../types'

const DEFAULT_COLORS: BrandColors = {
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

export const createTheme = ({ colors, fonts }: Brand): Theme => ({
  colors: { ...DEFAULT_COLORS, ...colors },
  heading: fonts?.heading ?? fonts?.body ?? DEFAULT_FONT,
  body: fonts?.body ?? DEFAULT_FONT
})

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

/** Cells side by side that stack on a phone. */
export const Panels = ({ cells, style }: { cells: ReactNode[]; style?: CSSProperties }) => {
  const gap = 4
  const width = `${Math.floor((100 - gap * (cells.length - 1)) / cells.length)}%`

  return (
    <Table style={{ marginTop: 24 }}>
      <tr>
        {cells.flatMap((cell, index) => [
          ...(index > 0
            ? [
                <td key={`gap-${index}`} className="m-gap" width={`${gap}%`} style={{ width: `${gap}%`, fontSize: 0 }}>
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
