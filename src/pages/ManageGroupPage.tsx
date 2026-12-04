// The owner's settings: the same editors as the studio, saved one section at a
// time, with the goal list, invitations, and members.
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import ArrowBack from '@mui/icons-material/ArrowBack'
import Alert from '@mui/material/Alert'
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
import GoalList from '../components/config/GoalList.tsx'
import IdentitySection from '../components/config/IdentitySection.tsx'
import { GroupPreview } from '../components/config/Preview.tsx'
import ProblemList from '../components/config/ProblemList.tsx'
import StudioLayout from '../components/config/StudioLayout.tsx'
import GroupInviteControls from '../components/GroupInviteControls'
import GroupMemberRoster from '../components/GroupMemberRoster'
import { GroupError, GroupLoading, GroupMissing } from '../components/GroupUnavailable'
import ContentCard from '../components/layout/ContentCard'
import PageHeading from '../components/layout/PageHeading'
import { useGroups } from '../context/GroupsContext'
import { useGroupConfig } from '../hooks/useGroupConfig.ts'
import { api } from '../lib/api'
import type { Result } from '../lib/api/client.ts'
import type { GroupConfig, GroupSettingsInput } from '../lib/api/types.ts'
import {
  checkInInput, draftFromConfig, identityPatch, moved, type CheckInDraft, type IdentityDraft,
} from '../lib/config/draft.ts'
import { draftFromDefinition, sourcesOf, type GoalVariant } from '../lib/config/goalDraft.ts'
import { byPath, checkInProblems, identityProblems, serverProblems, type Problem } from '../lib/config/problems.ts'
import { localDateOf, pendingChangeText } from '../lib/page/format.ts'
import { goalAccent, kindLabel, methodLabels } from '../lib/page/goals.ts'
import { uuidPattern } from '../lib/page/ids.ts'
import { samplePage } from '../lib/preview/sample.ts'

export default function ManageGroupPage() {
  const { groupId = '' } = useParams()
  if (!uuidPattern.test(groupId)) return <GroupMissing />
  return <Screen key={groupId} groupId={groupId} />
}

function Screen({ groupId }: { groupId: string }) {
  const { status, config, refresh, replace } = useGroupConfig(groupId)
  if (status === 'loading') return <GroupLoading />
  if (status === 'missing') return <GroupMissing />
  if (!config) return <GroupError onRetry={() => void refresh()} />
  return <Settings config={config} refresh={refresh} replace={replace} />
}

type SectionName = 'identity' | 'checkIn' | 'goals'
type Note = { section: SectionName; problems: Problem[]; error: string | null; saved: string | null }

function Settings({ config, refresh, replace }: {
  config: GroupConfig; refresh: () => Promise<void>; replace: (config: GroupConfig) => void
}) {
  const navigate = useNavigate()
  const { updateGroupName, refresh: refreshGroups } = useGroups()
  const groupId = config.group_id
  const [loadedAt] = useState(() => Date.now())
  const today = localDateOf(loadedAt, config.time_zone)
  const stored = draftFromConfig(config)
  // Unsaved edits; null follows what is stored.
  const [identity, setIdentity] = useState<IdentityDraft | null>(null)
  const [checkIn, setCheckIn] = useState<CheckInDraft | null>(null)
  const [saving, setSaving] = useState<SectionName | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const [archiving, setArchiving] = useState<{ id: string; name: string } | null>(null)

  const goalDrafts = config.goals.map(draftFromDefinition)
  const sources = sourcesOf(goalDrafts)
  const ids = config.goals.map((goal) => goal.id)
  const preview = samplePage({
    ...stored, ...identity, checkIn: checkIn ?? stored.checkIn, goals: goalDrafts,
  }, today, config.time_zone)

  const noteFor = (section: SectionName) => note?.section === section ? note : null
  const fail = (section: SectionName, error: string | null, problems: Problem[] = []) => {
    setNote({ section, error, problems, saved: null })
    focusProblem(problems)
  }

  async function run(
    section: SectionName, write: () => Promise<Result<GroupConfig | unknown>>, saved: string,
    onOk: (data: unknown) => void,
  ) {
    if (saving) return
    setSaving(section)
    setNote(null)
    const result = await write()
    if (result.ok) {
      onOk(result.data)
      setNote({ section, error: null, problems: [], saved })
    } else {
      // Show what is stored now; unsaved edits stay.
      await refresh()
      fail(section, result.error.message, serverProblems(result.error.fields))
    }
    setSaving(null)
  }

  const settings = (section: SectionName, patch: GroupSettingsInput, saved: string, after?: (next: GroupConfig) => void) =>
    run(section, () => api.updateGroupSettings({ group_id: groupId, expected_revision: config.config_revision, patch }),
      saved, (data) => { replace(data as GroupConfig); after?.(data as GroupConfig) })

  function saveIdentity() {
    if (!identity) return
    const found = identityProblems(identity)
    if (found.length) return fail('identity', null, found)
    void settings('identity', identityPatch(identity), 'Saved. Applies now.', (next) => {
      setIdentity(null)
      updateGroupName(groupId, next.name)
      refreshGroups()
    })
  }

  function saveCheckIn() {
    if (!checkIn) return
    const found = checkInProblems(checkIn)
    if (found.length) return fail('checkIn', null, found)
    void settings('checkIn', { check_in: checkInInput(checkIn) }, 'Saved.', () => setCheckIn(null))
  }

  const arrange = (order: string[], featured: string | null) => run('goals', () => api.arrangeGoals({
    group_id: groupId, expected_revision: config.config_revision, ordered_goal_ids: order, featured_goal_id: featured,
  }), 'Saved.', (data) => replace(data as GroupConfig))

  function archive(goalId: string) {
    const goal = config.goals.find((item) => item.id === goalId)
    if (!goal) return
    setArchiving(null)
    void run('goals', () => api.archiveGoal({ goal_id: goalId, expected_revision: goal.revision }),
      `Archived ${goal.name}. Its history is under past goals.`, () => void refresh())
  }

  const add = (variant: GoalVariant) => navigate(`/groups/${groupId}/goals/new?variant=${variant}`)
  const pending = config.check_in.pending

  const editor = (
    <Stack spacing={2}>
      <Section title="Who you are" note={noteFor('identity')} dirty={!!identity} saving={saving === 'identity'}
        onSave={saveIdentity} onUndo={() => { setIdentity(null); setNote(null) }}>
        <IdentitySection value={identity ?? stored} errors={byPath(noteFor('identity')?.problems ?? [])}
          onChange={(patch) => { setIdentity((current) => ({ ...(current ?? stored), ...patch })); setNote(null) }} />
      </Section>
      <Section title="Check-in" note={noteFor('checkIn')} dirty={!!checkIn} saving={saving === 'checkIn'}
        onSave={saveCheckIn} onUndo={() => { setCheckIn(null); setNote(null) }}>
        {pending && <Alert severity="info">{pendingChangeText(pending, today, config.time_zone)}</Alert>}
        <Typography variant="body2" color="text.secondary">
          The question and widgets apply now. Changes to how often, one tap or question, and the group threshold start with the next period.
        </Typography>
        <CheckInSection value={checkIn ?? stored.checkIn} errors={byPath(noteFor('checkIn')?.problems ?? [])}
          members={4}
          onChange={(patch) => { setCheckIn((current) => ({ ...(current ?? stored.checkIn), ...patch })); setNote(null) }} />
      </Section>
      <Section title="Goals and campaigns" note={noteFor('goals')}>
        <GoalList featured={config.featured_goal_id} busy={saving !== null} removeLabel="Archive"
          goals={config.goals.map((goal) => ({
            id: goal.id, name: goal.name, accent: goalAccent(goal),
            summary: `${kindLabel(goal)} · ${methodLabels[goal.method]}`,
          }))}
          onMove={(id, by) => void arrange(moved(ids, ids.indexOf(id), by), config.featured_goal_id)}
          onFeature={(id) => void arrange(ids, id)}
          onEdit={(id) => navigate(`/groups/${groupId}/goals/${id}/edit`)}
          onRemove={(id) => setArchiving(config.goals.find((goal) => goal.id === id) ?? null)} />
        <AddGoalButtons canSprint={sources.length > 0} onAdd={add} />
        <FormControlLabel label="Members can add their own personal goals"
          control={<Switch checked={config.personal_goals_allowed} disabled={saving !== null}
            onChange={(_, personal_goals_allowed) => void settings('goals', { personal_goals_allowed }, 'Saved. Applies now.')} />} />
        <Button component={Link} to={`/groups/${groupId}/goals/archive`} sx={{ alignSelf: 'flex-start' }}>
          Past goals and campaigns
        </Button>
      </Section>
      <ContentCard>
        <Stack spacing={2}>
          <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>Invite and members</Typography>
          <GroupInviteControls groupId={groupId} />
          <GroupMemberRoster groupId={groupId} isOwner onMembershipChange={() => { refreshGroups(); void refresh() }} />
        </Stack>
      </ContentCard>
    </Stack>
  )

  return (
    <>
      <PageHeading title={`Manage ${config.name}`} actions={(
        <Button component={Link} to={`/groups/${groupId}`} startIcon={<ArrowBack />}>Back to {config.name}</Button>
      )} />
      <StudioLayout editor={editor} preview={<GroupPreview page={preview} />} />
      <Dialog open={!!archiving} onClose={() => setArchiving(null)} aria-labelledby="archive-title">
        <DialogTitle id="archive-title">Archive {archiving?.name}?</DialogTitle>
        <DialogContent>It leaves the group page and takes no more records. Its history is kept.</DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setArchiving(null)}>Keep it</Button>
          <Button variant="contained" onClick={() => archiving && archive(archiving.id)}>Archive</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

function Section({ title, note, dirty, saving, onSave, onUndo, children }: {
  title: string; note: Note | null; dirty?: boolean; saving?: boolean
  onSave?: () => void; onUndo?: () => void; children: ReactNode
}) {
  return (
    <ContentCard>
      <Stack component="section" spacing={2} aria-label={title}>
        <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>{title}</Typography>
        {children}
        {note && <ProblemList problems={note.problems} error={note.error} />}
        {note?.saved && <Alert severity="success" role="status">{note.saved}</Alert>}
        {onSave && (
          <Stack direction="row" spacing={1}>
            <Button variant="contained" disabled={!dirty || saving} onClick={onSave}>
              {saving ? 'Saving…' : `Save ${title.toLowerCase()}`}
            </Button>
            {dirty && <Button color="inherit" disabled={saving} onClick={onUndo}>Undo changes</Button>}
          </Stack>
        )}
      </Stack>
    </ContentCard>
  )
}
