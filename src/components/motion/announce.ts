import { createContext, useContext } from 'react'

export const AnnounceContext = createContext<(message: string) => void>(() => {})

// Says the result of an action to screen readers.
export function useAnnounce() {
  return useContext(AnnounceContext)
}
