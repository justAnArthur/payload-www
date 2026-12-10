import type { GuideHeadingProps } from '../types'

export const Heading = ({ level, id, children }: GuideHeadingProps) => {
  const Tag = level === 3 ? 'h3' : 'h4'
  return (
    <Tag
      className={level === 3
        ? 'm-0 mt-4 text-[18px] leading-[1.4] font-semibold text-modo-foreground'
        : 'm-0 mt-2 text-[15px] leading-[1.5] font-semibold text-modo-foreground'}
      id={id}
    >
      {children}
    </Tag>
  )
}
