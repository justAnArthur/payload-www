/** What Payload's API said went wrong, for an answer that is not `ok`. */
export const readError = async (response: Response) => {
  const body = (await response.json().catch(() => null)) as { errors?: { message: string }[] } | null
  return body?.errors?.map(({ message }) => message).join(' ') || `The server answered ${response.status}.`
}
