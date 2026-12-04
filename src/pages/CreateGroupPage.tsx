// The studio: everything about a new group in one place, beside a preview of
// the page it will make. Only a name is needed.
import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Stack from '@mui/material/Stack'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import AddGoalButtons from '../components/config/AddGoalButtons.tsx'
import CheckInSection from '../components/config/CheckInSection.tsx'
import { focusProblem } from '../components/config/focus.ts'
import GoalEditor from '../components/config/GoalEditor.tsx'
import GoalList from '../components/config/GoalList.tsx'
import IdentitySection from '../components/config/IdentitySection.tsx'
import { GoalPreview, GroupPreview } from '../components/config/Preview.tsx'
import ProblemList from '../components/config/ProblemList.tsx'
import StudioLayout from '../components/config/StudioLayout.tsx'
import ContentCard from '../components/layout/ContentCard'
import PageHeading from '../components/layout/PageHeading'
import { useGroups } from '../context/GroupsContext'
import { useStoredState } from '../hooks/useStoredState.ts'
import { api } from '../lib/api'
import type { LocalDate } from '../lib/api/types.ts'
import { groupConfig, moved, newGroupDraft, orderedGoals, type GroupDraft } from '../lib/config/draft.ts'
import {
  changeGoal, effectiveGoal, newGoalDraft, sourcesOf, variantOf, type GoalDraft, type GoalVariant,
} from '../lib/config/goalDraft.ts'
import { byPath, goalProblems, groupProblems, serverProblems, type Problem } from '../lib/config/problems.ts'
import { localDateOf } from '../lib/page/format.ts'
import { goalAccent, kindLabel, methodLabels } from '../lib/page/goals.ts'
import { sampleGoal, samplePage } from '../lib/preview/sample.ts'

const create = () => newGroupDraft(crypto.randomUUID())

export default function CreateGroupPage({ userId }: { userId: string }) {
  const navigate = useNavigate()
  const { reload } = useGroups()
  const [draft, update, clear, reset] = useStoredState<GroupDraft>(`daily-bread:${userId}:create-group`, create)
  const [zone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [today] = useState(() => localDateOf(Date.now(), zone))
  const [problems, setProblems] = useState<Problem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<GoalDraft | null>(null)
  const errors = byPath(problems)
  const sources = sourcesOf(draft.goals)
  const ordered = orderedGoals(draft.goals)

  const change = useCallback((patch: Partial<GroupDraft>) => {
    update((current) => ({ ...current, ...patch }))
    setProblems([])
    setError(null)
  }, [update])

  const add = (variant: GoalVariant) => setEditing(newGoalDraft(crypto.randomUUID(), variant,
    variant === 'sprint' ? sources[0]?.id : ''))

  function keep(goal: GoalDraft) {
    const exists = draft.goals.some((item) => item.id === goal.id)
    change({ goals: exists ? draft.goals.map((item) => item.id === goal.id ? goal : item) : [...draft.goals, goal] })
    setEditing(null)
  }

  function show(found: Problem[]) {
    setProblems(found)
    focusProblem(found)
  }

  async function submit() {
    if (saving) return
    const found = groupProblems(draft, today)
    if (found.length) return show(found)
    setSaving(true)
    setError(null)
    const result = await api.createGroupWithConfig({ group_id: draft.groupId, config: groupConfig(draft, zone) })
    if (result.ok) return done(result.data.group_id, result.data.time_zone_fallback)
    if (result.error.key === 'request_reused') {
      // An earlier attempt arrived and the draft has changed since.
      const existing = await api.getGroupConfig({ group_id: draft.groupId })
      if (existing.ok) {
        clear()
        reload()
        navigate(`/groups/${draft.groupId}/manage`, { replace: true })
        return
      }
      update((current) => ({ ...current, groupId: crypto.randomUUID() }))
    }
    setSaving(false)
    setError(result.error.message)
    if (result.error.fields.length) show(serverProblems(result.error.fields))
  }

  function done(groupId: string, zoneFallback: boolean) {
    clear()
    reload()
    navigate(`/groups/${groupId}`, { replace: true, state: { invite: true, zoneFallback } })
  }

  const editor = (
    <Stack component="form" spacing={2} noValidate onSubmit={(event) => { event.preventDefault(); void submit() }}>
      <Section title="Who you are"><IdentitySection value={draft} onChange={change} errors={errors} /></Section>
      <Section title="Check-in">
        <CheckInSection value={draft.checkIn} errors={errors} members={4}
          onChange={(patch) => change({ checkIn: { ...draft.checkIn, ...patch } })} />
      </Section>
      <Section title="Goals and campaigns">
        <Stack id="field-goals" spacing={2}>
          <GoalList featured={draft.featuredGoalId} removeLabel="Remove"
            goals={ordered.map((goal) => {
              const { method } = effectiveGoal(goal, sources)
              return {
                id: goal.id, name: goal.name, accent: goalAccent({ kind: goal.kind, method: method || 'complete' }),
                summary: `${kindLabel(goal)}${method ? ` · ${methodLabels[method]}` : ''}`,
              }
            })}
            onMove={(id, by) => change({ goals: moved(ordered, ordered.findIndex((goal) => goal.id === id), by) })}
            onFeature={(featuredGoalId) => change({ featuredGoalId })}
            onEdit={(id) => setEditing(draft.goals.find((goal) => goal.id === id) ?? null)}
            onRemove={(id) => change({ goals: draft.goals.filter((goal) => goal.id !== id && goal.sourceGoalId !== id) })} />
          <AddGoalButtons canSprint={sources.length > 0} onAdd={add} />
          <FormControlLabel label="Members can add their own personal goals"
            control={<Switch checked={draft.personalGoalsAllowed}
              onChange={(_, personalGoalsAllowed) => change({ personalGoalsAllowed })} />} />
        </Stack>
      </Section>
      <ProblemList problems={problems} error={error} />
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
        <Button type="submit" variant="contained" size="large" disabled={saving}>
          {saving ? 'Creating…' : 'Create group'}
        </Button>
        <Button color="inherit" disabled={saving} onClick={() => { reset(); setProblems([]); setError(null); navigate('/') }}>
          Discard
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">
        Everything except goal history can be changed later. Dates follow the time zone {zone.replaceAll('_', ' ')}.
      </Typography>
    </Stack>
  )

  return (
    <>
      <PageHeading title="Create a group" />
      <StudioLayout editor={editor} preview={<GroupPreview page={samplePage(draft, today, zone)} />} />
      {editing && (
        <GoalDialog key={editing.id} initial={editing} sources={sources} today={today} zone={zone} groupId={draft.groupId}
          existing={draft.goals.some((goal) => goal.id === editing.id)} onClose={() => setEditing(null)} onKeep={keep} />
      )}
    </>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <ContentCard>
      <Stack spacing={2}>
        <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>{title}</Typography>
        {children}
      </Stack>
    </ContentCard>
  )
}

function GoalDialog({ initial, sources, today, zone, groupId, existing, onClose, onKeep }: {
  initial: GoalDraft; sources: ReturnType<typeof sourcesOf>; today: LocalDate; zone: string; groupId: string
  existing: boolean; onClose: () => void; onKeep: (goal: GoalDraft) => void
}) {
  const [goal, setGoal] = useState(() => changeGoal(initial, {}, sources))
  const [problems, setProblems] = useState<Problem[]>([])
  const title = `${existing ? 'Edit' : 'Add'} ${variantOf(goal) === 'shared' ? 'a goal' : `a ${variantOf(goal)}`}`

  function done() {
    const found = goalProblems(goal, sources, today)
    if (!found.length) return onKeep(goal)
    setProblems(found)
    focusProblem(found, 'goal.')
  }

  return (
    <Dialog open fullScreen onClose={onClose} aria-labelledby="goal-dialog-title">
      <DialogTitle id="goal-dialog-title">{title}</DialogTitle>
      <DialogContent dividers>
        <StudioLayout inDialog
          editor={(
            <Stack spacing={2}>
              <GoalEditor goal={goal} sources={sources} errors={byPath(problems)} members={4}
                onChange={(patch) => { setGoal((current) => changeGoal(current, patch, sources)); setProblems([]) }} />
              <ProblemList problems={problems} />
            </Stack>
          )}
          preview={<GoalPreview goal={sampleGoal(goal, sources, today)} today={today} zone={zone} groupId={groupId} />} />
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={done}>{existing ? 'Done' : 'Add to group'}</Button>
      </DialogActions>
    </Dialog>
  )
}
