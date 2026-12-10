import he from 'he'
import { APIError, type Payload, type PayloadRequest, type SanitizedCollectionConfig, type SanitizedGlobalConfig } from 'payload'

import type { TranslateResolver } from '../resolvers/types'
import { findEntityWithConfig, findStoredEntity, isolateReqLocale } from './findEntityWithConfig'
import { buildCrossLocaleTexts, crossLocaleMatch } from '../utils/crossLocale'
import { collectTranslatableFields } from '../review/collectTranslatableFields'
import { loadWrongLanguageCheck } from '../utils/languageDetector'
import { samePlaceholders } from '../utils/placeholders'
import { NO_RESOLVER_MESSAGE } from '../utils/noResolver'
import { plainText } from '../utils/plainText'
import { traverseFields } from './traverseFields'
import type { TranslateArgs, TranslateResult, ValueToTranslate } from './types'
import { updateEntity } from './updateEntity'

/** One-line, length-capped preview of a value for translation logs. */
const preview = (value: unknown) => {
  const flat = (typeof value === 'string' ? value : String(value ?? '')).replace(/\s+/g, ' ').trim()
  return JSON.stringify(flat.length > 60 ? `${flat.slice(0, 57)}…` : flat)
}

const localeCodes = (req: PayloadRequest) =>
  (req.payload.config.localization ? req.payload.config.localization.locales : [])
    .map((each) => typeof each === 'string' ? each : each.code)

const buildCrossLocaleTextsFor = async ({
  config,
  dataFrom,
  req,
  args
}: {
  config: SanitizedCollectionConfig | SanitizedGlobalConfig
  dataFrom: Record<string, unknown>
  req: PayloadRequest
  args: TranslateOperationArgs
}) => {
  const others = localeCodes(req).filter((each) => each !== args.locale && each !== args.localeFrom)

  const stored = await findStoredEntity({ collectionSlug: args.collectionSlug, globalSlug: args.globalSlug, id: args.id, req: isolateReqLocale(req) })
  const fieldsPerLocale: { locale: string; fields: ReturnType<typeof collectTranslatableFields> }[] = []
  for (const locale of others) {
    const { doc } = await findEntityWithConfig({
      collectionSlug: args.collectionSlug,
      globalSlug: args.globalSlug,
      id: args.id,
      locale,
      overrideAccess: args.overrideAccess,
      req
    })
    fieldsPerLocale.push({
      locale,
      fields: collectTranslatableFields({
        config,
        dataFrom,
        dataTarget: doc,
        stored: { doc: stored, locale },
        options: req.payload.config.custom?.translator?._options
      })
    })
  }

  return buildCrossLocaleTexts(fieldsPerLocale)
}

export type TranslateOperationArgs = (
  | {
  payload: Payload
}
  | {
  req: PayloadRequest
}
  ) &
  TranslateArgs

export const translateOperation = async (args: TranslateOperationArgs) => {
  const req: PayloadRequest =
    'req' in args
      ? args.req
      : ({
        payload: args.payload
      } as PayloadRequest)

  const { collectionSlug, globalSlug, id, locale, localeFrom, overrideAccess } = args

  // the default locale is the translation source; machine output must never overwrite it
  const { localization } = req.payload.config

  if (localization && locale === localization.defaultLocale) {
    throw new APIError(
      `Refusing to translate into the default locale "${localization.defaultLocale}" — it is the source of truth. Translate from it into a target locale instead.`,
      400
    )
  }

  const { config, doc: dataFrom } = await findEntityWithConfig({
    collectionSlug,
    globalSlug,
    id,
    locale: localeFrom,
    overrideAccess,
    req
  })

  const resolvers = (req.payload.config.custom?.translator?.resolvers as TranslateResolver[]) ?? []
  if (resolvers.length === 0) throw new APIError(NO_RESOLVER_MESSAGE, 400)

  const resolver = resolvers.find((each) => each.key === args.resolver)
  if (!resolver) throw new APIError(`Resolver with the key ${args.resolver} was not found`)

  const valuesToTranslate: ValueToTranslate[] = []
  const syncedValues = { count: 0 }

  let translatedData = args.data
  // form data from the admin is what the editor sees; a document read from the database is
  // checked against its stored values, which carry no afterRead defaults
  let stored: Record<string, unknown> | undefined

  if (!translatedData) {
    stored = await findStoredEntity({ collectionSlug, globalSlug, id, req: isolateReqLocale(req) })

    const { doc } = await findEntityWithConfig({
      collectionSlug,
      globalSlug,
      id,
      locale,
      overrideAccess,
      req
    })

    translatedData = doc
  }

  // untranslated mode also replaces copy written in another locale's language: long prose
  // via the statistical check, short fields via an exact duplicate of another locale's value
  const detectionOn = args.retranslateIdentical && req.payload.config.custom?.translator?.languageDetection !== false
  const wrongLanguageCheck = detectionOn ? await loadWrongLanguageCheck(localeCodes(req)) : null
  const crossLocale = detectionOn ? await buildCrossLocaleTextsFor({ config, dataFrom, req, args }) : undefined
  const isWrongLanguage = wrongLanguageCheck || crossLocale
    ? (target: unknown, path?: string) =>
        Boolean(wrongLanguageCheck?.(plainText(target), args.locale)) ||
        Boolean(crossLocale && path && crossLocaleMatch(crossLocale, path, args.locale, plainText(target)))
    : undefined

  traverseFields({
    dataFrom,
    emptyOnly: args.emptyOnly,
    fillOwnRows: args.fillOwnRows,
    retranslateIdentical: args.retranslateIdentical,
    isWrongLanguage,
    fields: config.fields,
    translatedData,
    valuesToTranslate,
    syncedValues,
    stored: stored ? { locale: args.locale, sibling: stored } : undefined,

    _options: req.payload.config.custom?.translator?._options
  })

  const entityLabel = `${collectionSlug || globalSlug}#${id ?? ''}`
  const direction = `${args.localeFrom}→${args.locale}`

  req.payload.logger.info({
    msg:
      `[translate] ${entityLabel} ${direction}: traversed ${valuesToTranslate.length} translatable value(s)` +
      (syncedValues.count ? `, synced ${syncedValues.count} field value(s)` : '')
  })

  const resolveResult = valuesToTranslate.length === 0
    ? { success: true as const, translatedTexts: [] as string[] }
    : await resolver.resolve({
    localeFrom: args.localeFrom,
    localeTo: args.locale,
    req,
    texts: valuesToTranslate.map((each) => each.value)
  })

  let result: TranslateResult

  if (!resolveResult.success) {
    req.payload.logger.warn({
      msg:
        `[translate] ${entityLabel} ${direction}: resolver failed — ${valuesToTranslate.length} value(s) traversed but NOT translated` +
        (valuesToTranslate.length
          ? `\n${valuesToTranslate.map((v) => `  ${v.path ?? '(unknown)'}: ${preview(v.value)}`).join('\n')}`
          : '')
    })
    result = {
      success: false
    }
  } else if (resolveResult.translatedTexts.length !== valuesToTranslate.length) {
    // results map back by position; a merged or split item would shift every later field
    req.payload.logger.error({
      msg: `[translate] ${entityLabel} ${direction}: resolver returned ${resolveResult.translatedTexts.length} value(s) for ${valuesToTranslate.length} — nothing applied`
    })
    result = {
      success: false
    }
  } else {
    const summary: string[] = []

    resolveResult.translatedTexts.forEach((translated, index) => {
      const entry = valuesToTranslate[index]
      // resolvers html-escape their output; a source that already holds entities keeps them
      const formattedValue = typeof entry.value === 'string' && /&[#\w]+;/.test(entry.value)
        ? translated
        : he.decode(translated)

      if (typeof entry.value === 'string' && !samePlaceholders(entry.value, formattedValue)) {
        summary.push(`  ${entry.path ?? '(unknown)'}: placeholders changed, kept source ${preview(entry.value)}`)
        entry.onTranslate(entry.value)
        return
      }

      summary.push(`  ${entry.path ?? '(unknown)'}: ${preview(entry.value)} → ${preview(formattedValue)}`)
      entry.onTranslate(formattedValue)
    })

    req.payload.logger.info({
      msg:
        `[translate] ${entityLabel} ${direction}: translated ${resolveResult.translatedTexts.length} value(s)` +
        (summary.length ? `\n${summary.join('\n')}` : '')
    })

    if (args.update && (valuesToTranslate.length > 0 || syncedValues.count > 0)) {
      const { _locale, _parent_id, createdAt, updatedAt, ...data } = translatedData

      await updateEntity({
        collectionSlug,
        data,
        depth: 0,
        globalSlug,
        id,
        locale,
        overrideAccess,
        req
      })
    }

    result = {
      success: true,
      translatedData,
      translatedCount: valuesToTranslate.length,
      syncedCount: syncedValues.count,
      dataFrom
    }
  }

  return result
}
