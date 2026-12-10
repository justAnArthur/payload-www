import { APIError, type PayloadRequest } from 'payload'

import { TRANSLATE_WORKFLOW_SLUG } from '../jobs/constants'

export const JOBS_SLUG = 'payload-jobs'

/**
 * the plugin registers the translate workflow whenever `review` or `autoTranslate` is on, so this only
 * fires when something later in the config removed it or the jobs collection
 */
export const JOBS_NOT_REGISTERED_MESSAGE =
  'The translate workflow or the payload-jobs collection is missing from the Payload config. The translator registers them when review or autoTranslate is on; check that no later plugin or config step replaces `jobs`.'

export const hasTranslateWorkflow = (req: PayloadRequest) =>
  Boolean(req.payload.config.jobs?.workflows?.some((workflow) => workflow.slug === TRANSLATE_WORKFLOW_SLUG)) &&
  Boolean(req.payload.collections[JOBS_SLUG as never])

export const assertTranslateJobs = (req: PayloadRequest) => {
  if (!hasTranslateWorkflow(req)) throw new APIError(JOBS_NOT_REGISTERED_MESSAGE, 500, null, true)
}
