// Where drafts are kept. Reading sessionStorage itself can throw when storage is
// blocked.
export function sessionStore(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}
