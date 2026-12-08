import type { CollectionAfterChangeHook } from 'payload'

import { TRANSLATE_WORKFLOW_SLUG } from './constants'
import { NO_RESOLVER_MESSAGE } from '../utils/noResolver'




type AnyDoc = { _status?: string; id?: number | string; updatedAt?: string | Date }

export type CreateAutoTranslateCollectionHookOptions = {
  
  collectionSlug: string
  
  defaultLocale?: string
  
  targetLocales?: string[]
  
  onlyOnPublished?: boolean
  
  workflowSlug?: string
  
  resolverKey?: string
}


export function createAutoTranslateCollectionHook(
  options: CreateAutoTranslateCollectionHookOptions
): { afterChange: CollectionAfterChangeHook } {
  const {
    collectionSlug,
    defaultLocale: defaultLocaleOption,
    targetLocales: targetLocalesOption,
    onlyOnPublished = true,
    workflowSlug = TRANSLATE_WORKFLOW_SLUG
  } = options

  const afterChange: CollectionAfterChangeHook = async ({ doc, req }) => {
    if (shouldSkipAutoTranslate(req.context)) return doc

    const typed = doc as AnyDoc
    const requestLocale = readRequestLocale(req)
    const defaultLocale =
      defaultLocaleOption ??
      readConfigDefaultLocale(req) ??
      ''

    if (!requestLocale || !defaultLocale || requestLocale !== defaultLocale) return doc
    if (!req.user) return doc
    if (onlyOnPublished && typed._status && typed._status !== 'published') return doc

    const targetLocales = targetLocalesOption ?? readTargetLocales(req, defaultLocale)
    if (targetLocales.length === 0) return doc

    const resolverKey = options.resolverKey ?? readFirstResolverKey(req)
    if (!resolverKey) {
      req.payload.logger.error({
        msg: `auto-translate skipped for collection ${collectionSlug}: ${NO_RESOLVER_MESSAGE} (Or pass \`resolverKey\` to \`createAutoTranslateCollectionHook\`.)`
      })
      return doc
    }

    const updatedAt = typed.updatedAt ?? new Date().toISOString()

    const toLocales = targetLocales.filter((toLocale) => toLocale !== defaultLocale)
    if (toLocales.length === 0) return doc

    try {
      // One workflow per document (not one per locale): it translates every
      // target locale sequentially, so the per-locale payload.update() calls
      // never race on the same document.
      // queued inside the save transaction, so a rolled back save queues nothing
      const job = await req.payload.jobs.queue({
        req,
        workflow: workflowSlug,
        input: {
          id: typed.id,
          updatedAt,
          collection: collectionSlug,
          fromLocale: defaultLocale,
          resolver: resolverKey || undefined,
          toLocales
        }
      })
      req.payload.logger.info({
        msg: `auto-translate: queued translation of ${collectionSlug}#${typed.id} → [${toLocales.join(', ')}] (job ${job.id})`
      })
    } catch (error) {
      req.payload.logger.error({
        msg: `auto-translate: failed to queue ${collectionSlug}#${typed.id}: ${String(error)}`
      })
    }

    return doc
  }

  return { afterChange }
}



function shouldSkipAutoTranslate(context: Record<string, unknown> | undefined): boolean {
  return Boolean((context as { disableAutoTranslate?: unknown } | undefined)?.disableAutoTranslate)
}

function readRequestLocale(req: unknown): string {
  if (!req || typeof req !== 'object') return ''
  const locale = (req as { locale?: unknown }).locale
  return typeof locale === 'string' && locale.length > 0 ? locale : ''
}

function readConfigDefaultLocale(req: unknown): string {
  if (!req || typeof req !== 'object') return ''
  const config = (req as { payload?: { config?: { localization?: { defaultLocale?: unknown } } } })
    .payload?.config
  const def = config?.localization?.defaultLocale
  return typeof def === 'string' && def.length > 0 ? def : ''
}

function readTargetLocales(req: unknown, defaultLocale: string): string[] {
  if (!req || typeof req !== 'object') return []
  const list = (req as { payload?: { config?: { localization?: { locales?: unknown } } } })
    .payload?.config?.localization?.locales
  if (!Array.isArray(list) || list.length === 0) return []
  const out: string[] = []
  for (const entry of list) {
    const code = typeof entry === 'string' ? entry : (entry as { code?: unknown })?.code
    if (typeof code === 'string' && code.length > 0 && code !== defaultLocale) {
      out.push(code)
    }
  }
  return out
}

function readFirstResolverKey(req: unknown): string {
  if (!req || typeof req !== 'object') return ''
  const custom = (req as { payload?: { config?: { custom?: { translator?: { resolvers?: unknown } } } } })
    .payload?.config?.custom?.translator?.resolvers
  if (!Array.isArray(custom) || custom.length === 0) return ''
  const first = custom[0] as { key?: unknown }
  return typeof first?.key === 'string' ? first.key : ''
}
