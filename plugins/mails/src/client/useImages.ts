import { useEffect, useRef, useState } from 'react'

import { readError } from './readError'

type Answer = { data: string } | { problem: string }

/** The image is in the address already, so this asks nobody for anything. */
const showsHere = (data: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image()
    image.onload = () => resolve(true)
    image.onerror = () => resolve(false)
    image.src = data
  })

const ask = async (endpoint: string, url: string): Promise<Answer> => {
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url })
    })
    if (!response.ok) return { problem: `The image ${url} could not be checked: ${await readError(response)}` }
    const answer = (await response.json()) as Answer
    if ('problem' in answer || (await showsHere(answer.data))) return answer
    return { problem: `The image ${url} cannot be shown here: it is broken, or the panel's policy does not allow data: images.` }
  } catch {
    return { problem: `The image ${url} could not be checked: the server cannot be reached.` }
  }
}

/**
 * The mail with its images in it, as the server got them without being signed in. The browser itself never asks for
 * an image: it would send the cookies of the person who looks, and show what the recipient may not see.
 */
export const useImages = (html: string | undefined, endpoint: string) => {
  const loaded = useRef(new Map<string, Answer>())
  const [result, setResult] = useState<{ html: string; shown: string; problems: string[] }>()

  useEffect(() => {
    if (html === undefined) return
    let current = true
    const load = async () => {
      // a parsed document loads nothing by itself
      const mail = new DOMParser().parseFromString(html, 'text/html')
      const images = [...mail.querySelectorAll('img[src]')]
      const problems = new Set<string>()
      await Promise.all(images.map(async (image) => {
        const src = image.getAttribute('src')!
        image.removeAttribute('src')
        // a placeholder has no image yet
        if (src.includes('{{')) return
        const answer = loaded.current.get(src) ?? (await ask(endpoint, src))
        if ('problem' in answer) return problems.add(answer.problem)
        loaded.current.set(src, answer)
        image.setAttribute('src', answer.data)
      }))
      if (current) setResult({ html, shown: `<!doctype html>${mail.documentElement.outerHTML}`, problems: [...problems] })
    }
    void load()
    return () => {
      current = false
    }
  }, [html, endpoint])

  // `shown` may be the mail before the last change, so that the preview does not flicker
  const checked = result !== undefined && result.html === html
  return { checked, shown: result?.shown, problems: checked ? result.problems : [] }
}
