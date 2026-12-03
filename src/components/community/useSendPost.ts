// Publishing a post or reply. The typed text and its request id are kept until
// the server confirms, so trying again after a lost connection posts once.
import { useState } from 'react'
import { needsNewRequestId, toAppError } from '../../lib/api/errors.ts'
import type { AppError } from '../../lib/api/errors.ts'
import { draftKey } from '../../lib/page/drafts.ts'
import type { PostCredit } from '../../lib/page/feed.ts'
import { useDraft } from '../../hooks/useDraft.ts'
import { useActions } from '../group/actions.ts'
import { useAnnounce } from '../motion/announce.ts'
import { useCommunity } from './context.ts'

export type PostNotice = { kind: PostCredit | 'earlier'; text: string }

const posted: Record<PostCredit, string> = {
  counted: 'Posted. Counted as your check-in.',
  needs_answer: 'Posted. Today’s question still needs your answer.',
  none: 'Posted.',
}

export function useSendPost(parentId: string | null) {
  const actions = useActions()
  const announce = useAnnounce()
  const { sentBody } = useCommunity()
  const field = parentId ? `reply:${parentId}` : 'post'
  const draft = useDraft(actions.storage, draftKey(actions.userId, actions.groupId, field), sentBody)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<AppError | null>(null)
  const [notice, setNotice] = useState<PostNotice | null>(null)

  function say(next: PostNotice) {
    setNotice(next)
    announce(next.text)
  }

  async function send() {
    const body = draft.current().text.trim()
    if (sending || !body) return
    setSending(true)
    setError(null)
    setNotice(null)
    const payload = { body, parentId }
    // An earlier attempt with different text may have arrived. Find out before
    // sending a second version of it.
    const earlier = draft.current().attempt
    if (earlier && earlier.payload !== JSON.stringify(payload)) {
      const found = await actions.findSent(earlier.id, parentId)
      if (found === undefined) {
        // Keep the earlier request on record until the server can be asked.
        setError(toAppError(null))
        setSending(false)
        return
      }
      if (draft.settle(found ?? undefined) === 'sent_then_edited') {
        setSending(false)
        say({ kind: 'earlier', text: 'Your earlier version was posted. Post again to add this one too.' })
        return
      }
    }
    const requestId = draft.begin(payload)
    const outcome = await actions.post({ requestId, body, parentId })
    if (outcome.ok) {
      draft.clear()
      say({ kind: outcome.data.credit, text: posted[outcome.data.credit] })
    } else if (outcome.error.kind === 'uncertain' && typeof await actions.findSent(requestId, parentId) === 'string') {
      draft.clear()
      say({ kind: 'none', text: posted.none })
    } else {
      if (needsNewRequestId(outcome.error)) draft.renew()
      setError(outcome.error)
    }
    setSending(false)
  }

  return {
    text: draft.text,
    setText: (text: string) => { draft.setText(text); setError(null); setNotice(null) },
    sending,
    error,
    notice,
    send,
  }
}
