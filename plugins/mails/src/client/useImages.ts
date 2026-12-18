import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { IMAGES_AT_ONCE, MAX_IMAGES } from '../constants'
import { readError } from './readError'

type Answer = { data: string; hash: string } | { problem: string }

const IMAGES = 'img[src]'
/** How the preview of a design draws a picture that each message brings. */
const SAMPLE = 'data:image/svg+xml,'

/** The image is in the address already, so this asks nobody for anything. */
const showsHere = (data: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image()
    image.onload = () => resolve(true)
    image.onerror = () => resolve(false)
    image.src = data
  })

let running = 0
const waiting: (() => void)[] = []

/** Runs a few questions at a time, so that a mail full of images does not hold up the rest of the panel. */
const inTurn = async <T,>(action: () => Promise<T>): Promise<T> => {
  if (running < IMAGES_AT_ONCE) running++
  else await new Promise<void>((resolve) => waiting.push(resolve))
  try {
    return await action()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

const ask = async (endpoint: string, url: string, signal: AbortSignal): Promise<Answer> => {
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
      signal
    })
    if (!response.ok) return { problem: `The image ${url} could not be checked: ${await readError(response)}` }
    return (await response.json()) as Answer
  } catch {
    return { problem: `The image ${url} could not be checked: the server cannot be reached.` }
  }
}

const shownHere = async (url: string, answer: Answer): Promise<Answer> =>
  'problem' in answer || (await showsHere(answer.data))
    ? answer
    : { problem: `The image ${url} cannot be shown here: it is broken, or the panel's policy does not allow data: images.` }

// a parsed document loads nothing by itself
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

/** The addresses to check. A placeholder has no image yet; a mail with more images than allowed is reported as such. */
const sourcesOf = (html: string) =>
  new Set([...new Set([...parse(html).querySelectorAll(IMAGES)].map((image) => image.getAttribute('src')!))]
    // a placeholder has no image yet, and a drawing of the preview is in the mail already
    .filter((src) => !src.includes('{{') && !src.startsWith(SAMPLE))
    .slice(0, MAX_IMAGES))

/**
 * The mail with its images in it, as the server got them without being signed in. The browser itself never asks for
 * an image: it would send the cookies of the person who looks, and show what the recipient may not see.
 *
 * The mail shows at once, and each image when it is there. `delay` is for a form somebody types in, so that a
 * half-typed address is not asked for.
 */
export const useImages = (html: string | undefined, endpoint: string, { delay = 0 } = {}) => {
  const [answers, setAnswers] = useState<ReadonlyMap<string, Answer>>(new Map())
  /** Each address that was asked for once, with what takes the question back. */
  const asked = useRef(new Map<string, () => void>())

  const forget = useCallback((sources: string[]) => {
    for (const src of sources) {
      asked.current.get(src)?.()
      asked.current.delete(src)
    }
    setAnswers((all) => new Map([...all].filter(([src]) => !sources.includes(src))))
  }, [])

  useEffect(() => {
    if (html === undefined) return
    const sources = sourcesOf(html)
    const gone = [...asked.current.keys()].filter((src) => !sources.has(src))
    if (gone.length > 0) forget(gone)

    for (const src of sources) {
      if (asked.current.has(src)) continue
      const controller = new AbortController()
      const { signal } = controller
      const timer = setTimeout(async () => {
        const got = await inTurn(async () => (signal.aborted ? undefined : ask(endpoint, src, signal)))
        const answer = got && (await shownHere(src, got))
        if (answer && !signal.aborted) setAnswers((all) => new Map(all).set(src, answer))
      }, delay)
      asked.current.set(src, () => {
        clearTimeout(timer)
        controller.abort()
      })
    }
  }, [html, endpoint, delay, answers, forget])

  useEffect(() => {
    const all = asked.current
    return () => {
      for (const stop of all.values()) stop()
      all.clear()
    }
  }, [])

  const result = useMemo(() => {
    if (html === undefined) return { shown: '', checked: false, problems: [], hashes: {} }
    const mail = parse(html)
    for (const image of mail.querySelectorAll(IMAGES)) {
      const src = image.getAttribute('src')!
      const answer = answers.get(src)
      if (src.startsWith(SAMPLE)) continue
      if (answer && 'data' in answer) image.setAttribute('src', answer.data)
      else image.removeAttribute('src')
    }
    const sources = [...sourcesOf(html)]
    const found = sources.map((src) => answers.get(src))
    return {
      shown: `<!doctype html>${mail.documentElement.outerHTML}`,
      checked: found.every((answer) => answer !== undefined),
      problems: found.flatMap((answer) => (answer && 'problem' in answer ? [answer.problem] : [])),
      /** Fingerprints of the images that are shown, by address. */
      hashes: Object.fromEntries(sources.flatMap((src) => {
        const answer = answers.get(src)
        return answer && 'data' in answer ? [[src, answer.hash]] : []
      })) as Record<string, string>
    }
  }, [html, answers])

  /** Asks again for the images that had a problem. */
  const retry = () => forget([...answers].filter(([, answer]) => 'problem' in answer).map(([src]) => src))

  /** Asks again for all of them. */
  const reload = () => forget([...asked.current.keys()])

  return { ...result, retry, reload }
}
