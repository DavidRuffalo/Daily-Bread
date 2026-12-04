import { useEffect, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { loadEntries, statusLabels, type Cursor, type Entry, type HistoryFilter } from '../lib/checkInEntries'
import { formatDateTime } from '../lib/page/format'
import DownloadCheckIns from './DownloadCheckIns'

export default function CheckInEntries({ groupId, zone }: { groupId: string; zone: string }) {
  const [expanded, setExpanded] = useState(false)
  const [filter, setFilter] = useState<HistoryFilter>('all')
  return (
    <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Hide check-in entries' : 'Show check-in entries'}
      </Button>
      {expanded && <>
        <TextField select size="small" label="Show check-ins" value={filter}
          onChange={(event) => setFilter(event.target.value as HistoryFilter)}>
          <MenuItem value="all">All check-ins</MenuItem>
          <MenuItem value="mine">My check-ins</MenuItem>
          <MenuItem value="needs_support">Needs support</MenuItem>
        </TextField>
        <EntryList key={filter} groupId={groupId} filter={filter} zone={zone} />
      </>}
      <DownloadCheckIns groupId={groupId} />
    </Stack>
  )
}

function EntryList({ groupId, filter, zone }: { groupId: string; filter: HistoryFilter; zone: string }) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [cursor, setCursor] = useState<Cursor | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const older = useRef<AbortController | null>(null)

  useEffect(() => {
    const request = new AbortController()
    void loadEntries(groupId, filter, null, request.signal).then((page) => {
      if (!request.signal.aborted) {
        setEntries(page.entries)
        setCursor(page.cursor)
      }
    }).catch(() => { if (!request.signal.aborted) setError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => { request.abort(); older.current?.abort() }
  }, [groupId, filter, retry])

  async function loadOlder() {
    if (!cursor || older.current) return
    const request = new AbortController()
    older.current = request
    setLoading(true)
    setError(false)
    try {
      const next = await loadEntries(groupId, filter, cursor, request.signal)
      if (request.signal.aborted) return
      setEntries((previous) => [...previous, ...next.entries])
      setCursor(next.cursor)
    } catch {
      if (!request.signal.aborted) setError(true)
    } finally {
      if (!request.signal.aborted) setLoading(false)
      older.current = null
    }
  }

  return (
    <Stack spacing={1} sx={{ width: '100%' }} aria-busy={loading}>
      {entries.length > 0 && <Stack component="ul" spacing={1} aria-label="Check-in entries" sx={{ pl: 2 }}>
        {entries.map((entry) => <li key={entry.entry_key}>
          <Typography sx={{ overflowWrap: 'anywhere' }}>{entry.author_name || 'Group member'} · {statusLabels[entry.status]}</Typography>
          <Typography variant="body2" color="text.secondary">{formatDateTime(entry.posted_at, zone)}</Typography>
          {entry.question && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{entry.question}</Typography>}
          {entry.answer && <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{entry.answer}</Typography>}
        </li>)}
      </Stack>}
      {error && <Alert severity="error" action={<Button onClick={() => {
        if (cursor) void loadOlder()
        else { setError(false); setLoading(true); setRetry((n) => n + 1) }
      }}>Retry</Button>}>Unable to load check-in entries.</Alert>}
      {loading && <Typography role="status">Loading check-ins…</Typography>}
      {!loading && !error && !entries.length && <Typography role="status">No check-ins match this filter.</Typography>}
      {cursor && !error && <Button disabled={loading} onClick={loadOlder}>Load older check-ins</Button>}
    </Stack>
  )
}
