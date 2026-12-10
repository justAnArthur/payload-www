import { strings } from '../i18n'
import { FigureSlot } from '../ui/Figure'
import type { FigureId, GuideRenderContext } from '../types'

/** A bundled or host screenshot through the Figure primitive, or a labelled empty slot when there is none. */
export const shot = (ctx: GuideRenderContext, id: FigureId, caption: string) => {
  const figure = ctx.figure(id)
  if (!figure) return <FigureSlot caption={caption} label={`${strings[ctx.guideLanguage].figureMissing} (${id})`}/>
  return <ctx.ui.Figure alt={figure.alt} caption={caption} height={figure.height} src={figure.src} width={figure.width}/>
}
