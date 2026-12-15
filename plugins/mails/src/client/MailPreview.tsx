'use client'

import { Button, useAllFormFields, useConfig, useLocale } from '@payloadcms/ui'
import { reduceFieldsToValues } from 'payload/shared'
import { useEffect, useRef, useState } from 'react'

import { MAILS } from '../constants'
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

type Result = { html: string; problems: string[]; open: string[] }

/** The mail as the form stands, saved or not, with what is wrong in it. */
export const MailPreview = () => {
  const [fields] = useAllFormFields()
  const { config } = useConfig()
  const { code: locale } = useLocale()
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState<string>()
  const [device, setDevice] = useState<Device>('Phone')
  const images = useImages(result?.html, `${config.routes.api}/${MAILS}/images`, { delay: 750 })
  const dialog = useRef<HTMLDialogElement>(null)

  const url = `${config.routes.api}/${MAILS}/render`
  // as text, so the effect runs when the mail changes and not on every render of the form
  const body = JSON.stringify({ data: reduceFieldsToValues(fields, true), locale })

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
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
      }
    }
    const timer = setTimeout(() => void load(), 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [url, body])

  const problems = [...(result?.problems ?? []), ...images.problems]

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
      {error && <p role="alert" style={{ margin: 0 }}>{error}</p>}
      {problems.length > 0 && (
        <ul style={{ margin: 0, padding: '8px 12px 8px 28px', background: 'var(--theme-warning-50)' }}>
          {problems.map((problem) => <li key={problem}>{problem}</li>)}
        </ul>
      )}
      {retry && <div>{retry}</div>}
      {result && result.open.length > 0 && (
        <p style={{ margin: 0, color: 'var(--theme-elevation-600)' }}>Filled for each contact: {result.open.join(', ')}</p>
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
