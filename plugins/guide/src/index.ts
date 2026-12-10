import type { AdminDependencies, Config } from 'payload'

import { assetsEndpoint } from './assets/endpoint'
import { PACKAGE_NAME } from './constants'
import { contentPaths, resolveOptions } from './options'
import type { GuideOptions } from './types'

/** Key of a host component path in `admin.dependencies`, so `payload generate:importmap` picks it up. */
const dependencyKey = (path: string) => `${PACKAGE_NAME}:${path}`

/**
 * Adds the editor guide to the admin: a view at `/admin/guide` (see `options.path`) and a nav link.
 * Options are kept in the server-only `config.custom.guide`, where the view reads them.
 */
export const guidePlugin = (options: GuideOptions = {}) => (config: Config): Config => {
  if (options.disabled) return config

  const resolved = resolveOptions(options)

  const hostPaths = [
    ...Object.values(resolved.components ?? {}),
    ...(resolved.chapters ?? []).flatMap(({ content }) => contentPaths(content))
  ]
  const dependencies: AdminDependencies = { ...(config.admin?.dependencies ?? {}) }
  for (const path of hostPaths) dependencies[dependencyKey(path)] = { path, type: 'component' }

  return {
    ...config,
    admin: {
      ...(config.admin ?? {}),
      dependencies,
      components: {
        ...(config.admin?.components ?? {}),
        afterNavLinks: [
          ...(config.admin?.components?.afterNavLinks ?? []),
          ...(resolved.navLink
            ? [{ path: `${PACKAGE_NAME}/client#GuideNavLink`, clientProps: { path: resolved.path, label: resolved.label } }]
            : [])
        ],
        views: {
          ...(config.admin?.components?.views ?? {}),
          guide: {
            Component: `${PACKAGE_NAME}/rsc#GuideView`,
            path: resolved.path
          }
        }
      }
    },
    endpoints: [...(config.endpoints ?? []), assetsEndpoint],
    custom: {
      ...(config.custom ?? {}),
      guide: resolved
    }
  }
}
