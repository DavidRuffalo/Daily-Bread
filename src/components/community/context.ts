// What every community item needs to know about the group it is in.
import { createContext, useContext } from 'react'
import type { LocalDate } from '../../lib/api/types.ts'

export type CommunityInfo = {
  today: LocalDate
  zone: string
  // Owners may pin a top-level post for the rest of the day.
  canPin: boolean
  pinnedPostId: string | null
  highlight: string | null
  // The text of a loaded post, by id.
  sentBody: (id: string) => string | undefined
}

export const CommunityContext = createContext<CommunityInfo | null>(null)

export function useCommunity(): CommunityInfo {
  const info = useContext(CommunityContext)
  if (!info) throw new Error('useCommunity must be used inside CommunityRegion')
  return info
}

export const postLimit = 2000
