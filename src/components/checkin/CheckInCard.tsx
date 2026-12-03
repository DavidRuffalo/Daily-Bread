// The check-in interaction: one tap in quick mode, an answer in guided mode.
// The typed answer and its request id live in a draft, so an unconfirmed
// attempt can be retried safely, even after a reload or a new day.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { needsNewRequestId } from '../../lib/api/errors.ts'
import type { AppError } from '../../lib/api/errors.ts'
import type { CheckInState, LocalDate } from '../../lib/api/types.ts'
import { draftKey } from '../../lib/page/drafts.ts'
import {
  pendingChangeText, periodHeading, periodWord, scheduleLabel, upcomingDay,
} from '../../lib/page/format.ts'
import { useDraft } from '../../hooks/useDraft.ts'
import { checkInId, goTo, postElementId, useActions } from '../group/actions.ts'
import { useAnnounce } from '../motion/announce.ts'
import { useInitial } from '../motion/useInitial.ts'
import SeedSprout from '../viz/SeedSprout.tsx'

type Props = {
  checkIn: CheckInState
  today: LocalDate
  zone: string
  // The viewer's answer for this period, once it is in the community.
  answerId: string | null
  // The text of a loaded community post, by id.
  sentBody: (id: string) => string | undefined
  // Arrived here to check in, from a group tile.
  focusOnArrival: boolean
}

const answerLimit = 1000

export default function CheckInCard({ checkIn, today, zone, answerId, sentBody, focusOnArrival }: Props) {
  const actions = useActions()
  const announce = useAnnounce()
  const draft = useDraft(actions.storage, draftKey(actions.userId, actions.groupId, 'check-in'), sentBody)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<AppError | null>(null)
  const [justCheckedIn, setJustCheckedIn] = useState(false)
  const section = useRef<HTMLElement>(null)

  const period = checkIn.period
  const { credited, answered } = checkIn.me
  const guided = checkIn.mode === 'guided'
  const asking = !!period && (guided ? !answered && (!credited || checkIn.me.answer_required) : !credited)

  // Say so when the period or question changes underneath someone's typing.
  const [seen, setSeen] = useState({ date: period?.date ?? null, question: checkIn.question })
  const [notice, setNotice] = useState('')
  if (seen.date !== (period?.date ?? null) || seen.question !== checkIn.question) {
    setSeen({ date: period?.date ?? null, question: checkIn.question })
    if (seen.date !== (period?.date ?? null)) {
      setJustCheckedIn(false)
      setNotice(draft.text ? 'A new check-in period started. Your unsent answer is kept.' : '')
    } else if (draft.text) {
      setNotice('The question changed. Your unsent answer is kept.')
    }
  }

  useEffect(() => {
    if (!focusOnArrival) return
    section.current?.scrollIntoView({ block: 'start' })
    const field = section.current?.querySelector<HTMLElement>('textarea, [data-check-in]')
    ;(field ?? section.current)?.focus({ preventScroll: true })
  }, [focusOnArrival])

  async function submit(answer?: string) {
    if (sending || !period) return
    setSending(true)
    setError(null)
    setNotice('')
    const payload = { periodDate: period.date, answer, question: answer === undefined ? undefined : checkIn.question ?? '' }
    const requestId = draft.begin(payload)
    const outcome = await actions.checkIn({ requestId, ...payload })
    setSending(false)
    if (outcome.ok) {
      draft.clear()
      setJustCheckedIn(true)
      announce(`Checked in. Counted for ${periodWord(checkIn.schedule)}.`)
      return
    }
    // A lost response does not mean a lost answer; ask whether it arrived.
    if (outcome.error.kind === 'uncertain' && answer !== undefined
        && typeof await actions.findSent(requestId, null) === 'string') {
      draft.clear()
      announce('Your answer was posted.')
      return
    }
    if (needsNewRequestId(outcome.error)) draft.renew()
    setError(outcome.error)
  }

  return (
    <Stack component="section" id={checkInId} ref={section} tabIndex={-1} spacing={2}
      aria-labelledby="check-in-heading" aria-busy={sending} sx={{ outline: 'none', scrollMarginTop: 80 }}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography component="h2" variant="h6" id="check-in-heading" sx={{ fontWeight: 700 }}>
          {periodHeading(checkIn)}
        </Typography>
        <Chip size="small" variant="outlined" label={scheduleLabel(checkIn.schedule, checkIn.weekday_mask)} />
      </Stack>

      {!period ? (
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <SeedSprout stage="dormant" />
          <Box>
            <Typography>Today is a rest day for this group.</Typography>
            {checkIn.next_opens_at && (
              <Typography sx={{ fontWeight: 600 }}>
                Next check-in {upcomingDay(checkIn.next_opens_at, today, zone)}.
              </Typography>
            )}
          </Box>
        </Stack>
      ) : (
        <PeriodBody key={period.date} checkIn={checkIn} asking={asking} sending={sending}
          justCheckedIn={justCheckedIn} answerId={answerId}>
          {asking && (guided ? (
            <AnswerForm question={checkIn.question ?? ''} text={draft.text} sending={sending}
              onChange={(text) => { draft.setText(text); setError(null) }} onSubmit={submit} />
          ) : (
            <QuickButton schedule={checkIn.schedule} sending={sending} onClick={() => void submit()} />
          ))}
        </PeriodBody>
      )}

      {notice && <Alert severity="info" onClose={() => setNotice('')}>{notice}</Alert>}
      {/* Once the page shows it was recorded, an unconfirmed attempt needs no warning. */}
      {error && (asking || error.kind !== 'uncertain') && <Alert severity="error">{error.message}</Alert>}

      {!asking && !sending && guided && draft.text && (
        <Alert severity="info" action={<Button color="inherit" onClick={() => { draft.clear(); setError(null) }}>Discard</Button>}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>Not sent</Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{draft.text}</Typography>
        </Alert>
      )}

      {period?.partial && (
        <Typography variant="body2" color="text.secondary">
          This first period started partway through: checking in counts, and missing it doesn’t.
        </Typography>
      )}
      {checkIn.pending_change && (
        <Typography variant="body2" color="text.secondary">
          {pendingChangeText(checkIn.pending_change, today, zone)}
        </Typography>
      )}
    </Stack>
  )
}

// Mounted once per period, so it knows whether the sprout grew while watched.
function PeriodBody({ checkIn, asking, sending, justCheckedIn, answerId, children }: {
  checkIn: CheckInState
  asking: boolean
  sending: boolean
  justCheckedIn: boolean
  answerId: string | null
  children: ReactNode
}) {
  const wasCredited = useInitial(checkIn.me.credited)
  const credited = checkIn.me.credited
  const heading = useRef<HTMLHeadingElement>(null)
  // The button that was focused is gone; move to what replaced it.
  useEffect(() => {
    if (credited && justCheckedIn && !asking) heading.current?.focus()
  }, [credited, justCheckedIn, asking])

  return (
    <Stack spacing={2}>
      {credited && (
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <SeedSprout stage="sprout" grow={!wasCredited} size={112} />
          <Box>
            <Typography component="h3" variant="h5" ref={heading} tabIndex={-1} sx={{ fontWeight: 800, color: 'sprout.main' }}>
              Counted for {periodWord(checkIn.schedule)}
            </Typography>
            <Typography color="text.secondary">
              {asking ? 'Today’s question is still open.' : checkIn.me.answered ? 'Your answer is in the community.' : 'Your seed has sprouted.'}
            </Typography>
            {answerId && (
              <Button size="small" sx={{ px: 0 }} onClick={() => goTo(postElementId(answerId))}>See your answer</Button>
            )}
          </Box>
        </Stack>
      )}
      {!credited && !asking && !sending && <Typography>Nothing more to do right now.</Typography>}
      {children}
    </Stack>
  )
}

function QuickButton({ schedule, sending, onClick }: {
  schedule: CheckInState['schedule']
  sending: boolean
  onClick: () => void
}) {
  return (
    <ButtonBase data-check-in onClick={onClick} disabled={sending} focusRipple
      sx={(theme) => ({
        alignSelf: 'center', flexDirection: 'column', width: 208, height: 208, borderRadius: '50%',
        bgcolor: 'sprout.soft', border: 3, borderColor: 'sprout.main', color: 'sprout.main',
        transition: theme.transitions.create(['transform', 'box-shadow'], { duration: theme.motion.quick }),
        '&:hover': { transform: 'translateY(-2px)', boxShadow: 4 },
        '&:active': { transform: 'scale(0.96)' },
        '&.Mui-focusVisible': { outline: '3px solid', outlineColor: theme.palette.primary.main, outlineOffset: 4 },
      })}>
      <SeedSprout stage="seed" waiting={sending} size={112} />
      <Typography component="span" variant="h6" sx={{ fontWeight: 800 }}>
        {sending ? 'Checking in…' : 'Check in'}
      </Typography>
      <Typography component="span" variant="body2">for {periodWord(schedule)}</Typography>
    </ButtonBase>
  )
}

function AnswerForm({ question, text, sending, onChange, onSubmit }: {
  question: string
  text: string
  sending: boolean
  onChange: (text: string) => void
  onSubmit: (answer: string) => void
}) {
  const answer = text.trim()
  const length = Array.from(answer).length
  function submit(event: FormEvent) {
    event.preventDefault()
    if (answer && length <= answerLimit) onSubmit(answer)
  }
  return (
    <Stack component="form" spacing={1.5} onSubmit={submit} aria-label="Answer to check in"
      sx={{ bgcolor: 'sprout.soft', borderRadius: 1.5, p: 2 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <SeedSprout stage="seed" waiting={sending} size={64} />
        <Typography component="p" variant="h6" id="check-in-question" sx={{ fontWeight: 700, lineHeight: 1.35 }}>
          {question}
        </Typography>
      </Stack>
      <TextField multiline minRows={3} value={text} disabled={sending} onChange={(event) => onChange(event.target.value)}
        label="Your answer" error={length > answerLimit}
        helperText={length > answerLimit - 200 ? `${length} of ${answerLimit} characters` : 'Posts to the community.'}
        slotProps={{ htmlInput: { 'aria-describedby': 'check-in-question' } }}
        sx={{ '& .MuiInputBase-root': { bgcolor: 'background.paper' } }} />
      <Button type="submit" variant="contained" size="large" color="secondary"
        disabled={sending || !answer || length > answerLimit} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
        {sending ? 'Posting…' : 'Post and check in'}
      </Button>
    </Stack>
  )
}
