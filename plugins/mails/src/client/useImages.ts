import { useEffect, useState } from 'react'

const loads = (src: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image()
    image.onload = () => resolve(true)
    image.onerror = () => resolve(false)
    image.src = src
  })

/**
 * The images of the mail that do not show here: the address is wrong, or the panel's Content-Security-Policy blocks
 * it. The recipient could then get something that nobody saw. `checked` is false until each one was tried.
 */
export const useImages = (html: string | undefined) => {
  const [result, setResult] = useState<{ html: string; missing: string[] }>()

  useEffect(() => {
    if (html === undefined) return
    let current = true
    const check = async () => {
      // a parsed document loads nothing by itself
      const { images } = new DOMParser().parseFromString(html, 'text/html')
      // a placeholder has no image yet
      const sources = [...new Set([...images].map((image) => image.getAttribute('src') ?? ''))].filter((src) => !src.includes('{{'))
      const shown = await Promise.all(sources.map(loads))
      if (current) setResult({ html, missing: sources.filter((_, index) => !shown[index]) })
    }
    void check()
    return () => {
      current = false
    }
  }, [html])

  const checked = result !== undefined && result.html === html
  return { checked, missing: checked ? result.missing : [] }
}

export const describeMissing = (src: string) => `This image does not show here: ${src || 'it has no address'}`
