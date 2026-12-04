// Carries text from a goal to the community composer on the same page.
import { useMemo, useRef } from 'react'
import { composerId, goTo } from '../components/group/actions.ts'

export function useShareBox() {
  const listeners = useRef(new Set<(text: string) => void>())
  return useMemo(() => ({
    listen: (listener: (text: string) => void) => {
      listeners.current.add(listener)
      return () => { listeners.current.delete(listener) }
    },
    offer: (text: string) => {
      // Without a composer yet, at least take the member to the community.
      if (!listeners.current.size) goTo(composerId)
      listeners.current.forEach((listener) => listener(text))
    },
  }), [])
}
