import type { PayloadRequest } from 'payload'

/** codes of the configured locales, narrowed by the host's `localization.filterAvailableLocales` as the admin's locale menu is */
export const availableLocales = async (req: PayloadRequest): Promise<string[]> => {
  const { localization } = req.payload.config
  if (!localization) return []

  const { filterAvailableLocales, locales } = localization
  const available = filterAvailableLocales ? await filterAvailableLocales({ locales, req }) : locales
  return available.map((each) => typeof each === 'string' ? each : each.code)
}
