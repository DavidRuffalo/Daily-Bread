import { useCallback, useState, type ReactNode } from 'react'
import { visuallyHidden } from '../layout/visuallyHidden.ts'
import { AnnounceContext } from './announce.ts'

export default function LiveAnnouncer({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState({ text: '', turn: 0 })
  const announce = useCallback((text: string) => setMessage((last) => ({ text, turn: last.turn + 1 })), [])
  return (
    <AnnounceContext.Provider value={announce}>
      {children}
      <div role="status" aria-live="polite" style={visuallyHidden}>
        {/* A repeated message needs a new node to be read again. */}
        <span key={message.turn}>{message.text}</span>
      </div>
    </AnnounceContext.Provider>
  )
}
