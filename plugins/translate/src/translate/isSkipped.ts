/**
 * whether a field or tab opts out of translation with `custom: { translator: { skip: true } }`.
 * `custom: { translatorSkip: true }` is the older, undocumented spelling and still counts
 */
export const isSkipped = (config: { custom?: unknown }): boolean => {
  const custom = config.custom
  if (!custom || typeof custom !== 'object') return false

  const { translator, translatorSkip } = custom as { translator?: unknown; translatorSkip?: unknown }
  if (translatorSkip) return true

  return Boolean(translator) && typeof translator === 'object' && (translator as { skip?: unknown }).skip === true
}
