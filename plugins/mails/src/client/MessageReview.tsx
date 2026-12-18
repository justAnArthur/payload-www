'use client'

import { Button, toast, useConfig, useDocumentInfo, useFormModified } from '@payloadcms/ui'
import { type CSSProperties, useEffect, useState } from 'react'

import { MAILS, MESSAGES } from '../constants'
import type { Review } from '../send/actions'
import type { MessageStatus } from '../types'
import { readError } from './readError'
import { useImages } from './useImages'

const ACTIONS: { name: string; label: string; done: string; on: MessageStatus[]; confirm?: string }[] = [
  { name: 'test', label: 'Send a test to me', done: 'The test is on its way to you.', on: ['draft', 'approved'] },
  { name: 'approve', label: 'Approve', done: 'Approved.', on: ['draft'] },
  { name: 'send', label: 'Send now', done: 'Sent.', on: ['approved'], confirm: 'Send this mail now?' },
  { name: 'replied', label: 'Mark as replied', done: 'Marked. A waiting follow-up was cancelled.', on: ['sent'] },
  { name: 'reopen', label: 'Back to draft', done: 'It is a draft again.', on: ['approved', 'failed', 'cancelled'] },
  { name: 'cancel', label: 'Cancel the message', done: 'Cancelled.', on: ['draft', 'approved', 'failed', 'sending'] }
]

const box: CSSProperties = { border: '1px solid var(--theme-elevation-150)', borderRadius: 4, padding: 16 }

/** What the contact will get, what stands in the way, and the buttons that move the message on. */
export const MessageReview = () => {
  const { id } = useDocumentInfo()
  const { config } = useConfig()
  const modified = useFormModified()
  const [review, setReview] = useState<Review>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const images = useImages(review?.html, `${config.routes.api}/${MAILS}/images`)

  const base = `${config.routes.api}/${MESSAGES}/${id}`

  useEffect(() => {
    // after a save the form is unmodified again, and the result may have changed
    if (!id || modified) return
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch(`${base}/review`, { credentials: 'include', signal: controller.signal })
        if (!response.ok) throw new Error(await readError(response))
        setReview((await response.json()) as Review)
        setError(undefined)
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
      }
    }
    void load()
    return () => controller.abort()
  }, [base, id, modified, attempt])

  if (!id) return <p>Save the draft to see the mail.</p>
  if (error) return <p role="alert">{error}</p>
  if (!review) return <p>Loading the mail…</p>

  // of an approved mail that takes its images with it; after the send they do not matter any more
  const changed = review.status === 'approved'
    ? Object.entries(review.images ?? {})
        .filter(([src, hash]) => images.hashes[src] !== undefined && images.hashes[src] !== hash)
        .map(([src]) => `The image ${src} changed since the approval.`)
    : []
  const problems = [...review.problems, ...images.problems, ...changed]
  const blocked = review.status === 'draft' || review.problems.length > 0 || (review.status === 'approved' && review.images)
  // an approval is for what was seen, the images included
  const approvable = Boolean(review.hash) && images.checked && images.problems.length === 0

  const run = async ({ name, done, confirm }: (typeof ACTIONS)[number]) => {
    if (confirm && !window.confirm(confirm)) return
    setBusy(true)
    try {
      const response = await fetch(`${base}/${name}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(name === 'approve' ? { hash: review.hash, images: images.hashes } : {})
      })
      if (!response.ok) throw new Error(await readError(response))
      toast.success(done)
      // the state, the dates and the form all changed on the server
      if (name !== 'test') window.location.reload()
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : String(reason))
      // the mail or an image may be another one now; show that one, so that it can be looked at and approved
      if (name === 'approve') {
        setAttempt((count) => count + 1)
        images.reload()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section style={{ display: 'grid', gap: 16, marginBottom: 32 }}>
      <h3 style={{ margin: 0 }}>Result for this contact</h3>

      {modified && <p role="status">You have unsaved changes. Save them to see the new result.</p>}

      {review.html && !images.checked && <p role="status">Checking the images…</p>}

      {problems.length > 0 && (
        <div style={{ ...box, background: 'var(--theme-warning-50)' }}>
          <strong>{blocked ? 'It cannot be sent yet:' : 'This does not show any more:'}</strong>
          <ul style={{ margin: '8px 0 0' }}>
            {problems.map((problem) => <li key={problem}>{problem}</li>)}
          </ul>
          {images.problems.length > 0 && (
            <Button buttonStyle="secondary" onClick={images.retry} size="small">
              Check the images again
            </Button>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {ACTIONS.filter(({ on }) => on.includes(review.status)).map((action) => (
          <Button
            key={action.name}
            buttonStyle={action.name === 'approve' || action.name === 'send' ? 'primary' : 'secondary'}
            disabled={busy || modified || (action.name === 'approve' && !approvable)}
            margin={false}
            onClick={() => void run(action)}
          >
            {action.label}
          </Button>
        ))}
      </div>

      {review.html && (
        <>
          <div style={box}>
            <div>From: {review.from}</div>
            {review.replyTo && <div>Replies to: {review.replyTo}</div>}
            {Boolean(review.cc?.length) && <div>Copy to: {review.cc!.join(', ')}</div>}
            {Boolean(review.bcc?.length) && <div>Blind copy to: {review.bcc!.join(', ')}{review.status !== 'draft' && ' (as the config says now)'}</div>}
            <div>To: {review.to}</div>
            <div>Kind: {review.kind}</div>
            <div>Subject: <strong>{review.subject}</strong></div>
          </div>
          {/* no scripts and no access to the admin, whatever the mail contains */}
          <iframe sandbox="" srcDoc={images.shown} title="Mail" style={{ ...box, padding: 0, width: '100%', height: 720 }} />
          <details>
            <summary>Text version</summary>
            <pre style={{ ...box, whiteSpace: 'pre-wrap' }}>{review.text}</pre>
          </details>
        </>
      )}
    </section>
  )
}
