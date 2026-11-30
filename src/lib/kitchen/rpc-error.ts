export function readableRpcError(message: string | undefined, fallback: string) {
  if (!message) return fallback
  const text = message.replace(/^P0001:\s*/, "").trim()
  if (
    text.length === 0 ||
    text.includes("kitchen_") ||
    text.includes("duplicate") ||
    text.includes("violates") ||
    text.includes("permission") ||
    text.includes("function") ||
    text.includes("schema")
  ) {
    return fallback
  }
  return text
}
