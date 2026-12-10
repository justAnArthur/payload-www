import { describe, expect, it } from 'bun:test'

import { TRANSLATE_WORKFLOW_SLUG } from '../src/jobs/constants'
import { loadLastJob } from '../src/review/lastJob'

const jobsRequest = ({ registered = true, find }: { registered?: boolean; find: () => Promise<{ docs: unknown[] }> }) => ({
  payload: {
    config: { jobs: registered ? { workflows: [{ slug: TRANSLATE_WORKFLOW_SLUG }] } : undefined },
    collections: registered ? { 'payload-jobs': {} } : {},
    find
  }
}) as never

const page = { collectionSlug: 'pages', id: 2 }

describe('loadLastJob', () => {
  it('returns the newest job that covered the entity and locale', async () => {
    const req = jobsRequest({
      find: async () => ({
        docs: [
          { id: 9, input: { collection: 'pages', id: 2, toLocales: ['cs'] } },
          { id: 8, input: { collection: 'pages', id: 2, toLocales: ['sk'] }, hasError: true, error: 'quota', createdAt: '2026-12-01' }
        ]
      })
    })

    expect(await loadLastJob(req, page, 'sk')).toEqual({ id: 8, createdAt: '2026-12-01', completedAt: undefined, processing: false, error: 'quota' })
  })

  it('returns null when no job has covered the entity yet', async () => {
    expect(await loadLastJob(jobsRequest({ find: async () => ({ docs: [] }) }), page, 'sk')).toBeNull()
  })

  it('fails closed when the jobs are missing', async () => {
    const req = jobsRequest({ registered: false, find: async () => ({ docs: [] }) })

    await expect(loadLastJob(req, page, 'sk')).rejects.toThrow('The translate workflow or the payload-jobs collection is missing from the Payload config')
  })

  it('passes on a failed jobs query instead of showing no job', async () => {
    const req = jobsRequest({ find: async () => { throw new Error('relation "payload_jobs" does not exist') } })

    await expect(loadLastJob(req, page, 'sk')).rejects.toThrow('relation "payload_jobs" does not exist')
  })
})
