import { APIError } from 'payload'

/** The mail must not go: something is missing or a rule forbids it. Nothing was sent. */
export class MailBlockedError extends APIError<{ problems: string[] }> {
  problems: string[]

  constructor(problems: string[]) {
    super(problems.join(' '), 422, { problems }, true)
    this.problems = problems
  }
}

/** Allowed, but not now: the cap or the spacing is used up, or the mail is not due. Nothing was sent. */
export class NotNowError extends APIError {
  constructor(message: string) {
    super(message, 429, undefined, true)
  }
}

/** The message is in another state than the action needs, or its sender is busy. */
export class ConflictError extends APIError {
  constructor(message: string) {
    super(message, 409, undefined, true)
  }
}

/** The transport did not confirm the mail. It may still have been delivered, e.g. after a timeout. */
export class SendFailedError extends APIError {
  constructor(message: string) {
    super(message, 502, undefined, true)
  }
}

/** Thrown by a transport when the server says that the address does not exist. */
export class RecipientRejectedError extends Error {}
