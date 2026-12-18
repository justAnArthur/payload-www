'use client'

import { Button, useAllFormFields, useConfig, useDocumentInfo, useLocale } from '@payloadcms/ui'
import { reduceFieldsToValues } from 'payload/shared'
import { useEffect, useRef, useState } from 'react'

import { MAILS, MESSAGES } from '../constants'
import type { Preview } from '../endpoints/mails'
import { readError } from './readError'
import { useImages } from './useImages'

const WIDTHS = { Phone: 375, Desktop: 680 }
type Device = keyof typeof WIDTHS

/**
 * The mail at its real width, scaled down to the room there is. The HTML is written into the frame instead
 * of loaded from an address, so it also works in an app that lets none of its pages be framed. The sandbox
 * lets no script run, whatever the mail contains.
 */
const Frame = ({ html, device, height }: { html: string; device: Device; height: string }) => {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const width = WIDTHS[device]

  useEffect(() => {
    if (!box.current) return
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width > 0) setScale(Math.min(1, contentRect.width / width))
    })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [width])

  return (
    <div ref={box} style={{ height, overflow: 'hidden', background: '#fff' }}>
      <iframe
        sandbox=""
        srcDoc={html}
        title={`Mail, ${device}`}
        style={{
          display: 'block', margin: scale === 1 ? '0 auto' : 0, border: 0, width, height: `${100 / scale}%`,
          transform: `scale(${scale})`, transformOrigin: '0 0'
        }}
      />
    </div>
  )
}

type Result = Preview

type Choice = { id: string; label: string }
type Listed = { id: string | number; status?: string; contact?: { name?: string | null; email?: string } | string | number | null }

/** The messages of this mail that the person may read, newest first. */
const useMessages = (api: string, mail: string | number | undefined) => {
  const [messages, setMessages] = useState<Choice[]>([])
  useEffect(() => {
    if (mail === undefined) return
    const controller = new AbortController()
    const query = `where[mail][equals]=${encodeURIComponent(mail)}&depth=1&limit=100&sort=-updatedAt&select[contact]=true&select[status]=true`
    fetch(`${api}/${MESSAGES}?${query}`, { credentials: 'include', signal: controller.signal })
      .then(async (response) => (response.ok ? ((await response.json()) as { docs: Listed[] }).docs : []))
      .then((docs) => setMessages(docs.map(({ id, status, contact }) => {
        const person = contact && typeof contact === 'object' ? contact : undefined
        return { id: String(id), label: [person?.name, person?.email ?? 'a contact you cannot see', status].filter(Boolean).join(' · ') }
      })))
      .catch(() => undefined)
    return () => controller.abort()
  }, [api, mail])
  return messages
}

/** The mail as the form stands, saved or not, with what is wrong in it. */
export const MailPreview = () => {
  const [fields] = useAllFormFields()
  const { config } = useConfig()
  const { code: locale } = useLocale()
  const { id } = useDocumentInfo()
  const messages = useMessages(config.routes.api, id)
  /** The message whose contact and values fill the mail; empty for the samples. */
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState<string>()
  const [device, setDevice] = useState<Device>('Phone')
  const images = useImages(result?.html, `${config.routes.api}/${MAILS}/images`, { delay: 750 })
  const dialog = useRef<HTMLDialogElement>(null)

  const url = `${config.routes.api}/${MAILS}/render`
  // as text, so the effect runs when the mail changes and not on every render of the form
  const data = reduceFieldsToValues(fields, true)
  const body = JSON.stringify({ data, locale, id, message: message || undefined })
  // the mail has no text in this language, but in others
  const others = (result?.textIn ?? []).filter((code) => code !== locale)
  const elsewhere = !message && !String(data.subject ?? '').trim() && others.length > 0

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body,
          signal: controller.signal
        })
        if (!response.ok) throw new Error(await readError(response))
        setResult((await response.json()) as Result)
        setError(undefined)
      } catch (reason) {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : String(reason))
        // not the mail of another message next to the error of this one; the samples may stay
        if (message) setResult(undefined)
      }
    }
    const timer = setTimeout(() => void load(), 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [url, body, message])

  // the images of an approved message, when they are other ones than at the approval
  const changed = Object.entries(result?.images ?? {})
    .filter(([src, hash]) => images.hashes[src] !== undefined && images.hashes[src] !== hash)
    .map(([src]) => `The image ${src} changed since the approval.`)
  const problems = elsewhere ? [] : [...(result?.problems ?? []), ...images.problems, ...changed]

  const retry = images.problems.length > 0 && (
    <Button buttonStyle="secondary" margin={false} onClick={images.retry} size="small">
      Check the images again
    </Button>
  )

  const devices = (
    <div role="group" aria-label="Width of the preview" style={{ display: 'flex', gap: 8 }}>
      {(Object.keys(WIDTHS) as Device[]).map((name) => (
        <Button
          key={name}
          aria-pressed={device === name}
          buttonStyle={device === name ? 'primary' : 'secondary'}
          margin={false}
          onClick={() => setDevice(name)}
          size="small"
        >
          {name}
        </Button>
      ))}
    </div>
  )

  return (
    <section style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
      <h3 style={{ margin: 0 }}>Preview</h3>
      {id !== undefined && (
        <label style={{ display: 'grid', gap: 4 }}>
          <span>Filled with</span>
          <select value={message} onChange={(event) => setMessage(event.target.value)}>
            <option value="">Samples</option>
            {messages.map(({ id: value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      )}
      {error && <p role="alert" style={{ margin: 0 }}>{error}</p>}
      {elsewhere && (
        <p role="status" style={{ margin: 0 }}>
          This mail has no text in {locale.toUpperCase()}. It has text in{' '}
          {others.map((code, index) => (
            <span key={code}>{index > 0 && ', '}<a href={`?locale=${code}`}>{code.toUpperCase()}</a></span>
          ))}.
        </p>
      )}
      {result?.note && <p role="status" style={{ margin: 0 }}>{result.note}</p>}
      {Boolean(result?.cc?.length) && <p style={{ margin: 0 }}>Copy to: {result!.cc!.join(', ')}</p>}
      {Boolean(result?.bcc?.length) && <p style={{ margin: 0 }}>Blind copy to: {result!.bcc!.join(', ')}</p>}
      {problems.length > 0 && (
        <ul style={{ margin: 0, padding: '8px 12px 8px 28px', background: 'var(--theme-warning-50)' }}>
          {problems.map((problem) => <li key={problem}>{problem}</li>)}
        </ul>
      )}
      {retry && <div>{retry}</div>}
      {result && result.open.length > 0 && (
        <p style={{ margin: 0, color: 'var(--theme-elevation-600)' }}>Samples, filled for each message: {result.open.join(', ')}</p>
      )}
      {result && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
            {devices}
            <Button buttonStyle="secondary" margin={false} onClick={() => dialog.current?.showModal()} size="small">
              Full size
            </Button>
          </div>
          <div style={{ border: '1px solid var(--theme-elevation-150)' }}>
            <Frame device={device} height="60vh" html={images.shown} />
          </div>
          <dialog
            ref={dialog}
            aria-label="Preview in full size"
            style={{ width: 'min(760px, 96vw)', maxWidth: 'none', maxHeight: 'none', padding: 16, border: 0 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
              {devices}
              <Button buttonStyle="secondary" margin={false} onClick={() => dialog.current?.close()} size="small">
                Close
              </Button>
            </div>
            <Frame device={device} height="80vh" html={images.shown} />
          </dialog>
        </>
      )}
    </section>
  )
}
