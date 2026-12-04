// A goal or campaign being configured: which choices apply to its shape, how
// widget selections follow that shape, and what is sent to the database.
import type {
  Direction, GoalDefinitionInput, GoalDefinitionView, GoalKind, GoalScope, Method, Participation,
  ResponseMode, Rhythm,
} from '../api/types.ts'
import { compatibleGoalWidgets } from './compatibility.ts'
import type { GoalShape, GoalWidgetKey } from './compatibility.ts'
import { defaultGoalWidgets } from './defaults.ts'

export type GoalVariant = 'shared' | 'personal' | 'sprint' | 'challenge'

export type GoalDraft = {
  id: string
  kind: GoalKind
  scope: GoalScope
  sourceGoalId: string
  name: string
  method: Method | ''
  participation: Participation
  rhythm: Rhythm
  collectiveRhythm: Rhythm
  personalized: boolean
  unit: string
  direction: Direction | ''
  target: string
  groupThreshold: number
  collectiveTarget: string
  responseMode: ResponseMode
  responsePrompt: string
  deadlineDate: string
  widgets: GoalWidgetKey[]
  rhythmTouched: boolean
  widgetsTouched: boolean
}

// A goal a sprint can count from.
export type GoalSource = { id: string; name: string; method: Method; unit: string }

export function sourcesOf(goals: GoalDraft[]): GoalSource[] {
  return goals.flatMap((goal) => goal.scope === 'shared' && goal.kind === 'goal'
    && (goal.method === 'complete' || goal.method === 'add')
    ? [{ id: goal.id, name: goal.name.trim() || 'Unnamed goal', method: goal.method, unit: goal.unit.trim() }]
    : [])
}

export function variantOf(goal: Pick<GoalDraft, 'kind' | 'scope'>): GoalVariant {
  if (goal.kind === 'linked_campaign') return 'sprint'
  if (goal.kind === 'independent_campaign') return 'challenge'
  return goal.scope === 'personal' ? 'personal' : 'shared'
}

export function newGoalDraft(id: string, variant: GoalVariant, sourceGoalId = ''): GoalDraft {
  const campaign = variant === 'sprint' || variant === 'challenge'
  return {
    id,
    kind: variant === 'sprint' ? 'linked_campaign' : variant === 'challenge' ? 'independent_campaign' : 'goal',
    scope: variant === 'personal' ? 'personal' : 'shared',
    sourceGoalId, name: '', method: '', participation: campaign ? 'collective' : 'individual',
    rhythm: 'daily', collectiveRhythm: campaign ? 'one_time' : 'weekly', personalized: false, unit: '',
    direction: '', target: '', groupThreshold: 100, collectiveTarget: '', responseMode: 'none',
    responsePrompt: '', deadlineDate: '', widgets: [], rhythmTouched: false, widgetsTouched: false,
  }
}

const suggestedRhythm: Record<Method, Rhythm> = { complete: 'daily', add: 'weekly', update: 'one_time' }

// What the choices add up to, with a sprint's method and unit taken from its source.
export function effectiveGoal(goal: GoalDraft, sources: GoalSource[]) {
  const linked = goal.kind === 'linked_campaign'
  const source = linked ? sources.find((item) => item.id === goal.sourceGoalId) : undefined
  const method = linked ? source?.method ?? '' : goal.method
  const participation: Participation = goal.kind !== 'goal' ? 'collective'
    : goal.scope === 'personal' || method === 'update' ? 'individual' : goal.participation
  const individual = participation !== 'collective'
  const collective = participation !== 'individual'
  const rhythm = individual ? goal.rhythm : null
  const collectiveRhythm: Rhythm | null = !collective ? null : goal.kind !== 'goal' ? 'one_time' : goal.collectiveRhythm
  const fixedOnce = method === 'complete' && (rhythm === 'daily' || rhythm === 'one_time')
  const canPersonalize = individual && goal.scope === 'shared' && !!method && !fixedOnce
  const shape: GoalShape = {
    kind: goal.kind, scope: goal.scope, method: method || null, participation,
    rhythm, collective_rhythm: collectiveRhythm,
  }
  return {
    linked, source, method, participation, individual, collective, rhythm, collectiveRhythm, shape,
    unit: linked ? source?.unit ?? '' : goal.unit.trim(),
    needsTarget: individual && !!method && !fixedOnce,
    canPersonalize,
    personalized: canPersonalize && goal.personalized,
    canDeadline: rhythm === 'one_time' || collectiveRhythm === 'one_time',
  }
}

// Applies a change. Until someone picks widgets, the selection follows the
// defaults; afterwards their choices stay and only ones that no longer fit drop.
export function changeGoal(goal: GoalDraft, patch: Partial<GoalDraft>, sources: GoalSource[]): GoalDraft {
  const next = { ...goal, ...patch }
  if (patch.rhythm) next.rhythmTouched = true
  if (patch.widgets) next.widgetsTouched = true
  if (patch.method && !next.rhythmTouched) next.rhythm = suggestedRhythm[patch.method]
  const { shape, method } = effectiveGoal(next, sources)
  if (!method) return next
  if (!next.widgetsTouched) next.widgets = defaultGoalWidgets(shape)
  return next
}

// The selected widgets that fit the current shape.
export function fittingWidgets(goal: GoalDraft, sources: GoalSource[]): GoalWidgetKey[] {
  const { shape, method } = effectiveGoal(goal, sources)
  return method ? compatibleGoalWidgets(shape).filter((key) => goal.widgets.includes(key)) : []
}

export function asNumber(text: string): number | undefined {
  const trimmed = text.trim().replaceAll(',', '')
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) return undefined
  return Number(trimmed)
}

// The definition as the database takes it: only what applies.
export function serializeGoal(goal: GoalDraft, sources: GoalSource[]): GoalDefinitionInput {
  const e = effectiveGoal(goal, sources)
  const prompt = goal.responsePrompt.trim()
  const responds = !e.linked && goal.responseMode !== 'none'
  return {
    kind: goal.kind,
    scope: goal.scope,
    name: goal.name.trim(),
    ...(e.linked ? { source_goal_id: goal.sourceGoalId } : {
      method: e.method || undefined,
      unit: e.method && e.method !== 'complete' ? e.unit : undefined,
    }),
    participation: e.participation,
    ...(e.rhythm && {
      rhythm: e.rhythm,
      personalized: e.personalized,
      target: e.needsTarget ? asNumber(goal.target) : 1,
      group_threshold: goal.scope === 'shared' ? goal.groupThreshold : undefined,
    }),
    direction: e.method === 'update' ? goal.direction || undefined : undefined,
    ...(e.collectiveRhythm && {
      collective_rhythm: e.collectiveRhythm,
      collective_target: asNumber(goal.collectiveTarget),
    }),
    response_mode: e.linked ? 'none' : goal.responseMode,
    response_prompt: responds && prompt ? prompt : undefined,
    deadline_date: e.canDeadline && goal.deadlineDate ? goal.deadlineDate : undefined,
    widgets: fittingWidgets(goal, sources),
  }
}

// An edit also says what to clear.
export function serializeEdit(goal: GoalDraft, sources: GoalSource[]): GoalDefinitionInput {
  const input = serializeGoal(goal, sources)
  return {
    ...input,
    response_prompt: input.response_mode === 'none' ? undefined : input.response_prompt ?? '',
    deadline_date: effectiveGoal(goal, sources).canDeadline ? goal.deadlineDate : undefined,
  }
}

export function draftFromDefinition(definition: GoalDefinitionView): GoalDraft {
  const pending = (timeline: 'individual' | 'collective') =>
    definition.pending_targets.find((item) => item.timeline === timeline)
  const base = newGoalDraft(definition.id, variantOf(definition), definition.source_goal_id ?? '')
  const text = (value: number | undefined) => value === undefined || value === null ? '' : String(value)
  return {
    ...base,
    name: definition.name,
    method: definition.method,
    participation: definition.participation,
    rhythm: definition.rhythm ?? base.rhythm,
    collectiveRhythm: definition.collective_rhythm ?? base.collectiveRhythm,
    personalized: definition.personalized,
    unit: definition.unit ?? '',
    direction: definition.direction ?? '',
    target: text(pending('individual')?.target ?? definition.target),
    groupThreshold: pending('individual')?.group_threshold ?? definition.group_threshold ?? 100,
    collectiveTarget: text(pending('collective')?.target ?? definition.collective_target),
    responseMode: definition.response_mode,
    responsePrompt: definition.response_prompt ?? '',
    deadlineDate: definition.deadline_date ?? '',
    widgets: definition.widgets,
    rhythmTouched: true,
    widgetsTouched: true,
  }
}
