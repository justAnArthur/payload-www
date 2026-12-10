import type { Endpoint } from 'payload'

import { canAccessAdmin } from '../access'
import { ASSETS_ENDPOINT } from '../constants'

/** Serves the screenshots bundled with the plugin to admin users only, since they show the admin. */
export const assetsEndpoint: Endpoint = {
  path: `${ASSETS_ENDPOINT}/:file`,
  method: 'get',
  handler: async (req) => {
    if (!req.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (!(await canAccessAdmin(req))) return Response.json({ error: 'Forbidden' }, { status: 403 })

    const match = /^([a-z0-9-]+)\.webp$/.exec(String(req.routeParams?.file ?? ''))
    // the image data is large, so it loads on the first request instead of with the config
    const { figureData } = await import('../generated/figureData')
    const id = match?.[1]
    if (!id || !Object.hasOwn(figureData, id)) return Response.json({ error: 'Not found' }, { status: 404 })

    return new Response(Buffer.from(figureData[id], 'base64'), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, max-age=86400'
      }
    })
  }
}
