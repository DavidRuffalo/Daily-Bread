// The fields of a goal or campaign. Only the choices that apply to the shape so
// far are shown; hidden values stay in the draft.
import ArrowDownward from '@mui/icons-material/ArrowDownward'
import ArrowUpward from '@mui/icons-material/ArrowUpward'
import CheckCircle from '@mui/icons-material/CheckCircle'
import Groups from '@mui/icons-material/Groups'
import Person from '@mui/icons-material/Person'
import Timeline from '@mui/icons-material/Timeline'
import AddCircle from '@mui/icons-material/AddCircle'
import Alert from '@mui/material/Alert'
import Chip from '@mui/material/Chip'
import FormControlLabel from '@mui/material/FormControlLabel'
import Stack from '@mui/material/Stack'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { compatibleGoalWidgets } from '../../lib/config/compatibility.ts'
import { toggled } from '../../lib/config/draft.ts'
import {
  effectiveGoal, variantOf, type GoalDraft, type GoalSource, type GoalVariant,
} from '../../lib/config/goalDraft.ts'
import { formatDate } from '../../lib/page/format.ts'
import { methodLabels, participationLabels, rhythmLabels } from '../../lib/page/goals.ts'
import { goalWidgetInfo } from '../widgets/registry.ts'
import ThresholdControl from './ThresholdControl.tsx'
import TileGroup from './TileGroup.tsx'
import WidgetGallery from './WidgetGallery.tsx'

type Props = {
  goal: GoalDraft
  sources: GoalSource[]
  errors: Record<string, string>
  members: number
  // The goal has history, so what it measures can no longer change.
  locked?: boolean
  onChange: (patch: Partial<GoalDraft>) => void
}

const nouns: Record<GoalVariant, string> = {
  shared: 'Goal', personal: 'Goal', sprint: 'Sprint', challenge: 'Challenge',
}

const rhythms = [
  { value: 'daily' as const, title: 'Daily', example: 'Starts fresh each day' },
  { value: 'weekly' as const, title: 'Weekly', example: 'Monday to Sunday' },
  { value: 'every_30_days' as const, title: 'Every 30 days', example: 'Rolling 30-day cycles' },
  { value: 'one_time' as const, title: 'One time', example: 'Reach it once' },
]

export default function GoalEditor({ goal, sources, errors, members, locked = false, onChange }: Props) {
  const variant = variantOf(goal)
  const e = effectiveGoal(goal, sources)
  const noun = nouns[variant]
  const counted = e.method === 'add' ? e.unit || 'units' : 'completions'
  const targetLabel = e.method === 'complete'
    ? (e.rhythm === 'weekly' ? 'Days each week' : 'Days in each 30')
    : e.method === 'update' ? `Target value${e.unit ? ` (${e.unit})` : ''}` : `Target (${e.unit || 'units'})`

  const field = (path: string, label: string, value: string, change: (text: string) => void,
    options: { help?: string; numeric?: boolean; required?: boolean; type?: string } = {}) => (
    <TextField id={`field-goal.${path}`} label={label} value={value} required={options.required} type={options.type}
      error={!!errors[path]} helperText={errors[path] ?? options.help}
      slotProps={{
        htmlInput: options.numeric ? { inputMode: 'decimal' } : undefined,
        inputLabel: options.type === 'date' ? { shrink: true } : undefined,
      }}
      onChange={(event) => change(event.target.value)} />
  )

  return (
    <Stack spacing={2.5}>
      {variant === 'personal' && (
        <Alert severity="info">Everyone in the group can see this. Only you can change it or record on it.</Alert>
      )}
      {variant === 'sprint' && !locked && (
        <TileGroup path="goal.source_goal_id" legend="Counts from" error={errors.source_goal_id} selected={[goal.sourceGoalId]}
          onSelect={(sourceGoalId) => onChange({ sourceGoalId })}
          options={sources.map((source) => ({
            value: source.id, title: source.name,
            example: source.method === 'add' ? `Adds up ${source.unit}` : 'Counts completions',
          }))} />
      )}
      {field('name', `${noun} name`, goal.name, (name) => onChange({ name }), { required: true })}

      {locked && (
        <Stack spacing={1}>
          <Stack direction="row" useFlexGap spacing={0.75} sx={{ flexWrap: 'wrap' }}>
            {[
              e.method && methodLabels[e.method], participationLabels[e.participation],
              e.rhythm && rhythmLabels[e.rhythm], e.collectiveRhythm && `Shared: ${rhythmLabels[e.collectiveRhythm].toLowerCase()}`,
              e.unit, goal.direction && e.method === 'update' && (goal.direction === 'increase' ? 'Going up' : 'Going down'),
              e.personalized && 'Own targets', goal.deadlineDate && `Due ${formatDate(goal.deadlineDate)}`,
            ].filter(Boolean).map((label) => <Chip key={String(label)} size="small" label={label} />)}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            This goal already has history, so what it measures is fixed. To change that, archive it and start a new one.
          </Typography>
        </Stack>
      )}

      {!locked && variant !== 'sprint' && (
        <TileGroup path="goal.method" legend="How progress is recorded" error={errors.method} selected={[goal.method]}
          onSelect={(method) => onChange({ method })}
          options={[
            { value: 'complete' as const, title: 'Mark it done', example: 'Read, pray, stretch', picture: <CheckCircle /> },
            { value: 'add' as const, title: 'Build up a total', example: 'Miles run, pages read', picture: <AddCircle /> },
            ...(variant === 'challenge' ? [] : [
              { value: 'update' as const, title: 'Track a changing value', example: 'Savings, resting heart rate', picture: <Timeline /> },
            ]),
          ]} />
      )}
      {!locked && !e.linked && (e.method === 'add' || e.method === 'update')
        && field('unit', 'Unit', goal.unit, (unit) => onChange({ unit }), { required: true, help: 'Such as miles, pages, or dollars' })}
      {!locked && e.method === 'update' && (
        <TileGroup path="goal.direction" legend="Progress means" error={errors.direction} selected={[goal.direction]}
          onSelect={(direction) => onChange({ direction })}
          options={[
            { value: 'increase' as const, title: 'Going up', picture: <ArrowUpward /> },
            { value: 'decrease' as const, title: 'Going down', picture: <ArrowDownward /> },
          ]} />
      )}
      {!locked && variant === 'shared' && (e.method === 'complete' || e.method === 'add') && (
        <TileGroup path="goal.participation" legend="Who reaches it" selected={[goal.participation]}
          onSelect={(participation) => onChange({ participation })}
          options={[
            { value: 'individual' as const, title: 'Each person', example: 'Everyone has their own target', picture: <Person /> },
            { value: 'collective' as const, title: 'Together', example: 'One shared total', picture: <Groups /> },
            { value: 'both' as const, title: 'Both', example: 'Own targets and a shared total', picture: <Groups /> },
          ]} />
      )}
      {!locked && e.method && e.individual && (
        <TileGroup path="goal.rhythm" legend="How often" min={130} error={errors.rhythm} selected={[goal.rhythm]}
          onSelect={(rhythm) => onChange({ rhythm })} options={rhythms} />
      )}
      {!locked && e.canPersonalize && (
        <FormControlLabel label="Each member can set their own target"
          control={<Switch checked={goal.personalized} onChange={(_, personalized) => onChange({ personalized })} />} />
      )}
      {e.needsTarget && field('target', e.personalized ? `Starting ${targetLabel.toLowerCase()}` : targetLabel, goal.target,
        (target) => onChange({ target }), { required: true, numeric: true })}
      {!locked && e.method && e.collective && goal.kind === 'goal' && (
        <TileGroup path="goal.collective_rhythm" legend="The shared total" min={130} selected={[goal.collectiveRhythm]}
          onSelect={(collectiveRhythm) => onChange({ collectiveRhythm })} options={rhythms} />
      )}
      {e.method && e.collective && field('collective_target', `Shared target (${counted})`, goal.collectiveTarget,
        (collectiveTarget) => onChange({ collectiveTarget }), { required: true, numeric: true })}
      {!locked && e.method && e.canDeadline && field('deadline_date', 'Deadline', goal.deadlineDate,
        (deadlineDate) => onChange({ deadlineDate }), { type: 'date', help: 'Optional' })}

      {e.method && !e.linked && (
        <>
          <TileGroup path="goal.response_mode" legend="Written response when recording" min={130} selected={[goal.responseMode]}
            onSelect={(responseMode) => onChange({ responseMode })}
            options={[
              { value: 'none' as const, title: 'None' },
              { value: 'optional' as const, title: 'Optional' },
              { value: 'required' as const, title: 'Required' },
            ]} />
          {goal.responseMode !== 'none' && field('response_prompt', 'Response question', goal.responsePrompt,
            (responsePrompt) => onChange({ responsePrompt }),
            { help: `Leave empty to ask: How did "${goal.name.trim() || 'it'}" go?` })}
        </>
      )}
      {e.method && (
        <WidgetGallery path="goal.widgets" keys={compatibleGoalWidgets(e.shape)} info={goalWidgetInfo} selected={goal.widgets}
          error={errors.widgets}
          onToggle={(key) => onChange({ widgets: toggled(compatibleGoalWidgets(e.shape), goal.widgets, key) })} />
      )}
      {e.individual && goal.scope === 'shared' && goal.widgets.includes('goal_streak_group') && (
        <ThresholdControl label="Group streak needs" value={goal.groupThreshold} members={members}
          onChange={(groupThreshold) => onChange({ groupThreshold })} />
      )}
    </Stack>
  )
}
