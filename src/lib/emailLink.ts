export const emailLinkErrorFields = ['error', 'error_code', 'error_description']

export function withoutEmailLinkError(hash: string): string {
  const params = new URLSearchParams(hash.slice(1))
  if (!emailLinkErrorFields.some((key) => params.has(key))) return hash
  for (const key of emailLinkErrorFields) params.delete(key)
  const remaining = params.toString()
  return remaining ? '#' + remaining : ''
}
