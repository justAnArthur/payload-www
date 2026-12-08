/** a resolver that needs a key fails when the config is built, not on the first translation */
export const requireApiKey = (resolver: string, apiKey: unknown): string => {
  if (typeof apiKey !== 'string' || apiKey.trim() === '') {
    throw new Error(
      `@justanarthur/payload-plugin-translator: ${resolver}({ apiKey }) got a blank or missing key. Pass a real API key, or leave the resolver out of \`translator({ resolvers })\`.`
    )
  }
  return apiKey
}
