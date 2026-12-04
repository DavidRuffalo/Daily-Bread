// Reloads when something on the page is due to change (a period closing, the
// next one opening, a pin expiring, midnight), and when the tab comes back.
import { useEffect } from 'react'
import type { GroupPage } from '../lib/api/types.ts'
import { refreshDelay, retryDelay } from '../lib/page/clock.ts'

export function usePeriodRefresh(page: GroupPage | null, fetchedAt: number, failures: number, onDue: () => void) {
  useEffect(() => {
    if (!page) return
    const delay = failures ? retryDelay(failures) : refreshDelay(page, performance.now() - fetchedAt)
    const timer = window.setTimeout(onDue, delay)
    return () => window.clearTimeout(timer)
  }, [page, fetchedAt, failures, onDue])

  useEffect(() => {
    // A sleeping device pauses timers, so returning always reloads.
    const visible = () => { if (document.visibilityState === 'visible') onDue() }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', onDue)
    return () => {
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('online', onDue)
    }
  }, [onDue])
}
