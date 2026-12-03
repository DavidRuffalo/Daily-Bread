// Unsent text and the request id that goes with it. Both survive a reload, so a
// retry after an unconfirmed attempt repeats the same request and cannot post
// or record twice.
export type Attempt = { id: string; payload: string }
export type Draft = { text: string; attempt: Attempt | null }

export const emptyDraft: Draft = { text: '', attempt: null }

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

export function draftKey(userId: string, groupId: string, field: string): string {
  return `daily-bread:draft:${userId}:${groupId}:${field}`
}

// Storage can be missing or full; the draft then lives only in memory.
export function readDraft(storage: Storage | null, key: string): Draft {
  try {
    const stored: unknown = JSON.parse(storage?.getItem(key) ?? 'null')
    if (typeof stored !== 'object' || stored === null) return emptyDraft
    const { text, attempt } = stored as Partial<Draft>
    return {
      text: typeof text === 'string' ? text : '',
      attempt: typeof attempt?.id === 'string' && typeof attempt.payload === 'string' ? attempt : null,
    }
  } catch {
    return emptyDraft
  }
}

export function writeDraft(storage: Storage | null, key: string, draft: Draft): void {
  try {
    if (!draft.text && !draft.attempt) storage?.removeItem(key)
    else storage?.setItem(key, JSON.stringify(draft))
  } catch {
    // Keeping the in-memory copy is all that can be done.
  }
}

// One id per payload: it changes only when what would be sent changes.
export function attemptFor(draft: Draft, payload: unknown, newId: () => string): Attempt {
  const text = JSON.stringify(payload)
  return draft.attempt?.payload === text ? draft.attempt : { id: newId(), payload: text }
}

// Settles an unconfirmed attempt once the server's copy is visible. `sent` is
// the stored body for the attempt's id, or undefined if there is none.
export type Settled = { draft: Draft; outcome: 'unknown' | 'sent' | 'sent_then_edited' }

export function settle(draft: Draft, sent: string | undefined): Settled {
  if (!draft.attempt || sent === undefined) return { draft, outcome: 'unknown' }
  if (sent.trim() === draft.text.trim()) return { draft: emptyDraft, outcome: 'sent' }
  // The earlier text arrived; what is typed now is something new.
  return { draft: { text: draft.text, attempt: null }, outcome: 'sent_then_edited' }
}
