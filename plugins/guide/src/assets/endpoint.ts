import type { Endpoint } from 'payload'

import { ASSETS_ENDPOINT } from '../constants'

/** Serves the screenshots bundled with the plugin, to signed-in users only (they show the admin). */
export const assetsEndpoint: Endpoint = {
  path: `${ASSETS_ENDPOINT}/:file`,
  method: 'get',
  handler: async (req) => {
    if (!req.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const file = String(req.routeParams?.file ?? '')
    const match = /^([a-z0-9-]+)\.webp$/.exec(file)
    // the image data is large, so it loads on the first request instead of with the config
    const { figureData } = await import('../generated/figureData')
    const base64 = match ? figureData[match[1]] : undefined
    if (!base64) return Response.json({ error: 'Not found' }, { status: 404 })

    return new Response(Buffer.from(base64, 'base64'), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, max-age=86400'
      }
    })
  }
}
