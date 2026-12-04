// Adding or editing one goal or campaign, beside a preview of its card. Owners
// manage shared ones; each member manages their own personal goals.
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import ArrowBack from '@mui/icons-material/ArrowBack'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Stack from '@mui/material/Stack'
import { focusProblem } from '../components/config/focus.ts'
import GoalEditor from '../components/config/GoalEditor.tsx'
import { GoalPreview } from '../components/config/Preview.tsx'
import ProblemList from '../components/config/ProblemList.tsx'
import StudioLayout from '../components/config/StudioLayout.tsx'
import { GroupError, GroupLoading, GroupMissing } from '../components/GroupUnavailable'
import ContentCard from '../components/layout/ContentCard'
import PageHeading from '../components/layout/PageHeading'
import { useGroupPage } from '../hooks/useGroupPage.ts'
import { useStoredState } from '../hooks/useStoredState.ts'
import { api } from '../lib/api'
import type { GroupPage } from '../lib/api/types.ts'
import {
  changeGoal, draftFromDefinition, newGoalDraft, serializeEdit, serializeGoal, variantOf,
  type GoalDraft, type GoalSource, type GoalVariant,
} from '../lib/config/goalDraft.ts'
import { byPath, goalProblems, serverProblems, type Problem } from '../lib/config/problems.ts'
import { findGoal } from '../lib/page/goals.ts'
import { uuidPattern } from '../lib/page/ids.ts'
import { sampleGoal } from '../lib/preview/sample.ts'

const variants: GoalVariant[] = ['shared', 'personal', 'sprint', 'challenge']

export default function GoalEditorPage({ userId }: { userId: string }) {
  const { groupId = '', goalId } = useParams()
  const [search] = useSearchParams()
  const asked = variants.find((item) => item === search.get('variant')) ?? 'shared'
  if (!uuidPattern.test(groupId)) return <GroupMissing />
  return <Screen key={`${groupId}-${goalId ?? asked}`} userId={userId} groupId={groupId} goalId={goalId} variant={asked} />
}

type ScreenProps = { userId: string; groupId: string; goalId?: string; variant: GoalVariant }

function Screen({ userId, groupId, goalId, variant }: ScreenProps) {
  const group = useGroupPage(groupId)
  const { page } = group
  if (group.status === 'loading') return <GroupLoading />
  if (group.status === 'missing') return <GroupMissing />
  if (!page) return <GroupError onRetry={group.retry} />

  const goal = goalId ? findGoal(page, goalId) : null
  const refusal = goalId
    ? !goal ? 'This goal was not found. It may have been archived.'
      : !goal.can_manage || !goal.definition ? 'You cannot edit this goal.' : null
    : variant === 'personal'
      ? page.viewer.can_create_personal_goal ? null : 'This group does not allow new personal goals.'
      : page.viewer.can_manage ? null : 'Only the group owner can add shared goals and campaigns.'
  if (refusal) {
    return (
      <ContentCard>
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <h1>Nothing to edit</h1>
          <Alert severity="info">{refusal}</Alert>
          <Button component={Link} to={`/groups/${groupId}`} variant="contained">Back to the group</Button>
        </Stack>
      </ContentCard>
    )
  }

  return (
    <Editor storageKey={`daily-bread:${userId}:${groupId}:goal-editor:${goalId ?? variant}`} page={page}
      goalId={goalId} variant={variant} refresh={group.refresh} />
  )
}

function Editor({ storageKey, page, goalId, variant, refresh }: {
  storageKey: string; page: GroupPage; goalId?: string; variant: GoalVariant; refresh: () => Promise<unknown>
}) {
  const navigate = useNavigate()
  const groupId = page.group.id
  const stored = goalId ? findGoal(page, goalId) : null
  const definition = stored?.definition ?? null
  const sources: GoalSource[] = page.goals.flatMap((item) =>
    item.kind === 'goal' && (item.method === 'complete' || item.method === 'add')
      ? [{ id: item.id, name: item.name, method: item.method, unit: item.unit ?? '' }] : [])
  const [goal, update, clear] = useStoredState<GoalDraft>(storageKey, () => definition
    ? draftFromDefinition(definition)
    : changeGoal(newGoalDraft(crypto.randomUUID(), variant, variant === 'sprint' ? sources[0]?.id : ''), {}, sources))
  const [problems, setProblems] = useState<Problem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const locked = !!definition && !definition.draft
  const shape = variantOf(goal)
  const back = shape === 'personal' || !page.viewer.can_manage ? `/groups/${groupId}` : `/groups/${groupId}/manage`
  const noun = shape === 'shared' ? 'goal' : shape === 'personal' ? 'personal goal' : shape
  const title = `${goalId ? 'Edit' : 'Add'} ${noun}`

  function leave() {
    clear()
    navigate(back)
  }

  function fail(message: string | null, found: Problem[]) {
    setSaving(false)
    setError(message)
    setProblems(found)
    focusProblem(found, 'goal.')
  }

  async function save() {
    if (saving) return
    const found = goalProblems(goal, sources, goalId ? undefined : page.today)
    if (found.length) return fail(null, found)
    setSaving(true)
    setError(null)
    const result = await api.saveGoal({
      goal_id: goal.id, group_id: groupId, expected_revision: definition?.revision ?? null,
      definition: definition ? serializeEdit(goal, sources) : serializeGoal(goal, sources),
    })
    if (result.ok) return leave()
    // A changed or already-saved goal: read it again, keeping what was typed.
    await refresh()
    if (result.error.key === 'request_reused') update((current) => ({ ...current, id: crypto.randomUUID() }))
    fail(result.error.message, serverProblems(result.error.fields))
  }

  async function archive() {
    if (!definition || saving) return
    setConfirming(false)
    setSaving(true)
    const result = await api.archiveGoal({ goal_id: definition.id, expected_revision: definition.revision })
    if (result.ok) return leave()
    await refresh()
    fail(result.error.message, [])
  }

  const editor = (
    <ContentCard>
      <Stack component="form" spacing={2.5} noValidate onSubmit={(event) => { event.preventDefault(); void save() }}>
        <GoalEditor goal={goal} sources={sources} errors={byPath(problems)} members={page.group.member_count}
          locked={locked}
          onChange={(patch) => { update((current) => changeGoal(current, patch, sources)); setProblems([]); setError(null) }} />
        {definition && (
          <Alert severity="info">
            Name, widgets, and responses apply now. A new target for a repeating goal starts with its next period.
          </Alert>
        )}
        <ProblemList problems={problems} error={error} />
        <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
          <Button type="submit" variant="contained" size="large" disabled={saving}>
            {saving ? 'Saving…' : goalId ? 'Save changes' : `Add ${noun}`}
          </Button>
          <Button color="inherit" disabled={saving} onClick={leave}>Cancel</Button>
          {definition && (
            <Button color="inherit" disabled={saving} onClick={() => setConfirming(true)} sx={{ ml: 'auto' }}>
              Archive
            </Button>
          )}
        </Stack>
      </Stack>
    </ContentCard>
  )

  return (
    <>
      <PageHeading title={title} actions={(
        <Button component={Link} to={back} startIcon={<ArrowBack />}>Back</Button>
      )} />
      <StudioLayout editor={editor}
        preview={<GoalPreview goal={sampleGoal(goal, sources, page.today)} today={page.today} zone={page.time_zone} groupId={groupId} />} />
      <Dialog open={confirming} onClose={() => setConfirming(false)} aria-labelledby="archive-title">
        <DialogTitle id="archive-title">Archive {definition?.name}?</DialogTitle>
        <DialogContent>It leaves the group page and takes no more records. Its history is kept.</DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setConfirming(false)}>Keep it</Button>
          <Button variant="contained" onClick={() => void archive()}>Archive</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
