/**
 * The OpenAI key the plugin runs with, or `undefined` when AI generation stays off.
 *
 * A key passed in options must be a real key: a blank one is a misconfiguration and throws.
 * Without one, `OPENAI_API_KEY` is read, and a blank value there counts as unset, like a
 * missing variable.
 */
export const resolveOpenaiApiKey = (
  optionKey: string | undefined,
  envKey: string | undefined
): string | undefined => {
  if (typeof optionKey === 'string') {
    if (optionKey.trim() === '') {
      throw new Error(
        '@justanarthur/payload-plugin-seo: `openaiApiKey` is blank. Pass a real OpenAI key, or leave the option out to read OPENAI_API_KEY (unset or blank keeps AI generation off).'
      )
    }
    return optionKey
  }
  return envKey?.trim() ? envKey : undefined
}
