/**
 * the shape `payload.db` returns for test documents: every field but the id and timestamps is
 * localized here, so each is keyed by locale. a value that is null or missing in a locale has no key
 */
export const storedDoc = (docsByLocale: Record<string, Record<string, unknown> | undefined>) => {
  const stored: Record<string, Record<string, unknown>> = {}
  for (const [locale, doc] of Object.entries(docsByLocale)) {
    for (const [key, value] of Object.entries(doc ?? {})) {
      if (key === 'id' || key === 'updatedAt' || key === 'createdAt' || value === null || value === undefined) continue
      ;(stored[key] ??= {})[locale] = value
    }
  }
  return stored
}
