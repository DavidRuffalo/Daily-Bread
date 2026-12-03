import { useEffect, useRef, useState } from 'react'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import { loadHistoryPage, type HistoryCursor } from '../../lib/checkInHistory'
import { statusLabels, type CheckIn } from '../../lib/checkIns'
import { supabase } from '../../lib/supabase'

type Notice = { severity: 'error' | 'info' | 'success'; message: string }

export default function DownloadCheckIns({ groupId, userId }: { groupId: string; userId: string }) {
  const request = useRef<AbortController | null>(null)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  async function download() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setNotice(null)

    try {
      const checkIns: CheckIn[] = []
      let cursor: HistoryCursor | null = null
      do {
        const page = await loadHistoryPage({
          groupId, userId, filter: 'mine', cursor, signal: controller.signal, pageSize: 100,
        })
        if (controller.signal.aborted) return
        checkIns.push(...page.rows)
        cursor = page.nextCursor
      } while (cursor)

      // A membership can disappear while the export is reading older pages.
      const { data, error } = await supabase.from('group_members').select('group_id')
        .eq('group_id', groupId).eq('user_id', userId).abortSignal(controller.signal).maybeSingle()
      if (controller.signal.aborted) return
      if (error) throw error
      if (!data) {
        setNotice({ severity: 'error', message: 'Your group membership changed. Refresh the group to continue.' })
      } else if (!checkIns.length) {
        setNotice({ severity: 'info', message: 'You have no check-ins in this group to download.' })
      } else {
        downloadCsv(checkIns)
        setNotice({ severity: 'success', message: 'Your check-in download started.' })
      }
    } catch {
      if (!controller.signal.aborted) {
        setNotice({ severity: 'error', message: 'Unable to download your check-ins. Try again.' })
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
      <Button size="small" startIcon={<FileDownloadOutlinedIcon />} aria-disabled={loading} onClick={download}>
        {loading ? 'Preparing your download…' : 'Download my check-ins'}
      </Button>
      {notice && <Alert severity={notice.severity}>{notice.message}</Alert>}
    </Stack>
  )
}

function csvRow(values: string[]) {
  return values.map((value) => {
    // Prefix formula-like text with visible, ordinary text before quoting it.
    const text = /^(?:[\s\p{Cf}]*[=+\-@＝＋－＠]|[\t\r\n])/u.test(value) ? 'Text — ' + value : value
    return '"' + text.replaceAll('"', '""') + '"'
  }).join(',')
}

function downloadCsv(checkIns: CheckIn[]) {
  const headings = ['Posted at', 'Status', 'Question', 'Answer', 'Week opens', 'Week closes', 'Weekly time zone']
  const rows = [csvRow(headings), ...checkIns.map((checkIn) => csvRow([
    checkIn.created_at, statusLabels[checkIn.status], checkIn.prompt, checkIn.note,
    checkIn.weekly_period?.opens_at ?? '', checkIn.weekly_period?.closes_at ?? '', checkIn.weekly_period?.time_zone ?? '',
  ]))]
  const csv = new Blob(['\uFEFF', rows.join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(csv)
  const link = document.createElement('a')
  link.href = url
  link.download = 'daily-bread-check-ins.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
