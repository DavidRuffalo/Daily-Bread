import { useEffect, useRef, useState } from 'react'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import { loadEntries, statusLabels, type Cursor, type Entry } from '../lib/checkInEntries'

type Notice = { severity: 'error' | 'info' | 'success'; message: string }

export default function DownloadCheckIns({ groupId }: { groupId: string }) {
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
      const checkIns: Entry[] = []
      let cursor: Cursor | null = null
      do {
        const page = await loadEntries(groupId, 'mine', cursor, controller.signal, 100)
        if (controller.signal.aborted) return
        checkIns.push(...page.entries)
        cursor = page.cursor
      } while (cursor)

      // A membership can disappear while the export is reading older pages.
      await loadEntries(groupId, 'mine', null, controller.signal, 1)
      if (controller.signal.aborted) return
      if (!checkIns.length) {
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

function downloadCsv(checkIns: Entry[]) {
  const headings = ['Posted at', 'Status', 'Question', 'Answer', 'Period opens', 'Period closes', 'Time zone']
  const rows = [csvRow(headings), ...checkIns.map((checkIn) => csvRow([
    checkIn.posted_at, statusLabels[checkIn.status], checkIn.question ?? '', checkIn.answer ?? '',
    checkIn.opens_at ?? '', checkIn.closes_at ?? '', checkIn.time_zone ?? '',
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
