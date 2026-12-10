// a stand-in for payload.find / findByID over documents with a localized slug, for the page tests

export type LocalizedDoc = { id: number; slugs: Record<string, string | null> }

type Condition = { equals?: string | number | null }
type FieldWhere = Record<string, Condition>
type OrWhere = { or: FindWhere[] }
export type FindWhere = FieldWhere | OrWhere

export type FindArgs = {
  locale: string
  limit?: number
  sort?: string
  where?: FindWhere
}

const isOr = (where: FindWhere): where is OrWhere => Array.isArray(where.or)

const slugIn = (doc: LocalizedDoc, locale: string) => doc.slugs[locale] ?? null

// payload's where clause reads the locale's own column, with no fallback, so null only matches
// null. `slug.<locale>` reads that locale's column instead
function matches(doc: LocalizedDoc, locale: string, where: FindWhere): boolean {
  if (isOr(where)) return where.or.some((clause) => matches(doc, locale, clause))
  return Object.entries(where).every(([path, { equals }]) => {
    if (path === 'id') return doc.id === equals
    const [, pathLocale = locale] = path.split('.')
    return slugIn(doc, pathLocale) === (equals ?? null)
  })
}

// locale 'all' reads every locale's slug, as payload does
const read = (doc: LocalizedDoc, locale: string) =>
  ({ id: doc.id, slug: locale === 'all' ? doc.slugs : slugIn(doc, locale) })

export function fakeLocalizedFind(docs: LocalizedDoc[]) {
  return {
    find: async ({ locale, limit, sort, where }: FindArgs) => {
      const matching = where ? docs.filter((doc) => matches(doc, locale, where)) : docs
      const sorted = sort === 'id' ? [...matching].sort((a, b) => a.id - b.id) : matching
      const page = limit ? sorted.slice(0, limit) : sorted
      return { docs: page.map((doc) => read(doc, locale)), totalDocs: matching.length, page: 1, totalPages: 1 }
    },
    findByID: async ({ id, locale }: { id: number; locale: string }) => {
      const doc = docs.find((d) => d.id === id)
      return doc ? read(doc, locale) : null
    }
  }
}
