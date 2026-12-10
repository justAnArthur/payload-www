'use client'

import { Link, useConfig, useTranslation } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import { formatAdminURL } from 'payload/shared'

import { localize } from '../i18n'
import type { Localized } from '../types'

export type GuideNavLinkProps = {
  /** The view path, e.g. `/guide`. */
  path: string
  label: Localized<string>
}

export const GuideNavLink = ({ path, label }: GuideNavLinkProps) => {
  const { config: { routes: { admin } } } = useConfig()
  const { i18n } = useTranslation()
  const pathname = usePathname()
  const href = formatAdminURL({ adminRoute: admin, path: path as `/${string}` })
  const active = pathname === href

  return (
    // Payload's Link (next/link) navigates inside the admin instead of reloading it, like the other nav links
    <Link aria-current={active ? 'page' : undefined} className={`nav__link${active ? ' active' : ''}`} href={href} id="nav-guide" prefetch={false}>
      {active && <div className="nav__link-indicator"/>}
      <span className="nav__link-label">{localize(label, i18n.language)}</span>
    </Link>
  )
}
