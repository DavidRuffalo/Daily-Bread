// Unsent text that survives reloads and failed requests (lib/page/drafts).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { attemptFor, emptyDraft, readDraft, settle, writeDraft } from '../lib/page/drafts.ts'
import type { Draft, Settled } from '../lib/page/drafts.ts'

// `lookup` reads the server's text for a request id out of whatever has been
// loaded, which settles an attempt whose response never arrived.
export function useDraft(storage: Storage | null, key: string, lookup?: (id: string) => string | undefined) {
  const [draft, setDraft] = useState(() => readDraft(storage, key))
  const latest = useRef(draft)

  // Storage is written at once, so a draft is cleared or kept correctly even
  // when the component that sent it has already gone.
  const save = useCallback((next: Draft) => {
    latest.current = next
    writeDraft(storage, key, next)
    setDraft(next)
  }, [storage, key])

  const methods = useMemo(() => ({
    current: () => latest.current,
    setText: (text: string) => save({ ...latest.current, text }),
    // The request id for what is about to be sent.
    begin: (payload: unknown) => {
      const attempt = attemptFor(latest.current, payload, () => crypto.randomUUID())
      save({ ...latest.current, attempt })
      return attempt.id
    },
    renew: () => save({ ...latest.current, attempt: null }),
    clear: () => save(emptyDraft),
    settle: (sent: string | undefined): Settled['outcome'] => {
      const result = settle(latest.current, sent)
      if (result.outcome !== 'unknown') save(result.draft)
      return result.outcome
    },
  }), [save])

  const sent = draft.attempt ? lookup?.(draft.attempt.id) : undefined
  const { settle: settleDraft } = methods
  useEffect(() => {
    if (sent !== undefined) settleDraft(sent)
  }, [sent, settleDraft])

  return { ...methods, text: draft.text, attempt: draft.attempt }
}
