// Where to go after signing in: the page remembered by RedirectToSignIn, or
// home. Only same-site paths are accepted.
export function returnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}
