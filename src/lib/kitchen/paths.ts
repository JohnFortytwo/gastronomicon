export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

const INVITE_PATH = /^\/kuchyne\/pozvanka\/[0-9a-fA-F-]{36}$/

export function safeKitchenNext(value: string | null | undefined) {
  if (!value || !INVITE_PATH.test(value)) return null
  return value
}

export function inviteCodeFromInput(value: string) {
  const trimmed = value.trim()
  const fromLink = trimmed.match(/pozvanka\/([0-9a-fA-F-]{36})/i)
  return (fromLink?.[1] ?? trimmed).trim()
}
