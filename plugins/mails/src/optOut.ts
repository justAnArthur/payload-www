import type { Payload } from 'payload'

import { PACKAGE_NAME } from './constants'
import type { MailsContext } from './options'
import { optOut as optOutContact } from './send/suppression'
import { verifyOptOut } from './token'

/** `invalid`: not one of our links. `test`: the link of a test mail, which changes nothing. */
export type OptOutResult = 'invalid' | 'test' | 'valid'

type OptOutActions = {
  check: (token: string) => OptOutResult
  run: (payload: Payload, token: string) => Promise<OptOutResult>
}

/** Kept in the config's `custom`, which Payload never sends to the browser. */
export const createOptOutActions = (context: MailsContext): OptOutActions => {
  const check = (token: string): OptOutResult => {
    const claim = verifyOptOut(context.secret, token)
    if (!claim) return 'invalid'
    return claim.test ? 'test' : 'valid'
  }
  return {
    check,
    run: async (payload, token) => {
      const claim = verifyOptOut(context.secret, token)
      if (claim && !claim.test) await optOutContact(context, payload, claim)
      return check(token)
    }
  }
}

const actionsOf = (payload: Pick<Payload, 'config'>): OptOutActions => {
  const actions = payload.config.custom?.[PACKAGE_NAME] as OptOutActions | undefined
  if (!actions) throw new Error(`[${PACKAGE_NAME}] \`mailsPlugin\` is not in this Payload config.`)
  return actions
}

/**
 * For the page the link opens: what the token is good for. Changes nothing, so it is safe on a GET. It reads only
 * the config, so `{ config: await config }` does too, and the page still works when the database does not.
 */
export const checkOptOut = (payload: Pick<Payload, 'config'>, token: string): OptOutResult => actionsOf(payload).check(token)

/** For a POST only: takes the contact of the token off every future mail. */
export const optOut = (payload: Payload, token: string): Promise<OptOutResult> => actionsOf(payload).run(payload, token)
