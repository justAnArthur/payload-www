import { Kbd as ModoKbd } from '@justanarthur/modo-ui/components/data-display/kbd'

import type { GuideKbdProps } from '../types'

export const Kbd = ({ children }: GuideKbdProps) => (
  <ModoKbd className="mx-[1px] translate-y-[-1px] px-[6px] py-[1px] text-[12px] text-modo-foreground">{children}</ModoKbd>
)
