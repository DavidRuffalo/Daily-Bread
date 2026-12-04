// What can be said about a draft before the database is asked. The database
// remains the authority; its field errors use the same paths.
import type { FieldError, LocalDate } from '../api/types.ts'
import { fieldMessage } from '../api/errors.ts'
import { orderedGoals, type CheckInDraft, type GroupDraft, type IdentityDraft } from './draft.ts'
import { asNumber, effectiveGoal, sourcesOf, type GoalDraft, type GoalSource } from './goalDraft.ts'

export type Problem = { path: string; message: string }

const problem = (path: string, message: string): Problem => ({ path, message })

export function identityProblems(draft: IdentityDraft): Problem[] {
  const found: Problem[] = []
  const name = draft.name.trim()
  if (!name) found.push(problem('name', 'Name the group.'))
  else if (name.length > 80) found.push(problem('name', 'Use at most 80 characters.'))
  if (draft.description.trim().length > 500) found.push(problem('description', 'Use at most 500 characters.'))
  return found
}

export function checkInProblems(draft: CheckInDraft): Problem[] {
  const found: Problem[] = []
  if (draft.schedule === 'weekdays' && !draft.weekdayMask) {
    found.push(problem('check_in.weekday_mask', 'Choose at least one day.'))
  }
  if (draft.mode === 'guided') {
    const question = draft.question.trim()
    if (!question) found.push(problem('check_in.question', 'Write the question members will answer.'))
    else if (question.length > 300) found.push(problem('check_in.question', 'Use at most 300 characters.'))
  }
  return found
}

function targetProblem(text: string, goal: { method: string; rhythm: string | null; collective: boolean }): string | null {
  const value = asNumber(text)
  if (value === undefined) return 'Enter a number.'
  if (Math.abs(value) >= 1e12) return 'That number is too large.'
  if (goal.method === 'update') return null
  if (value <= 0) return 'Enter a number above zero.'
  if (goal.method !== 'complete') return null
  const most = goal.collective ? 1_000_000 : goal.rhythm === 'weekly' ? 7 : 30
  return Number.isInteger(value) && value <= most ? null : `Choose a whole number from 1 to ${most}.`
}

export function goalProblems(goal: GoalDraft, sources: GoalSource[], today?: LocalDate): Problem[] {
  const e = effectiveGoal(goal, sources)
  const found: Problem[] = []
  const name = goal.name.trim()
  if (!name) found.push(problem('name', 'Name it.'))
  else if (name.length > 80) found.push(problem('name', 'Use at most 80 characters.'))
  if (e.linked && !e.source) found.push(problem('source_goal_id', 'Choose the goal this sprint counts from.'))
  if (!e.linked && !e.method) found.push(problem('method', 'Choose how progress is recorded.'))
  if (!e.method) return found
  if (!e.linked && e.method !== 'complete') {
    if (!e.unit) found.push(problem('unit', 'Say what is counted, such as miles or pages.'))
    else if (e.unit.length > 40) found.push(problem('unit', 'Use at most 40 characters.'))
  }
  if (e.method === 'update' && !goal.direction) found.push(problem('direction', 'Choose which way is progress.'))
  if (e.needsTarget) {
    const message = targetProblem(goal.target, { method: e.method, rhythm: e.rhythm, collective: false })
    if (message) found.push(problem('target', message))
  }
  if (e.collective) {
    const message = targetProblem(goal.collectiveTarget, { method: e.method, rhythm: null, collective: true })
    if (message) found.push(problem('collective_target', message))
  }
  if (goal.responseMode !== 'none' && goal.responsePrompt.trim().length > 300) {
    found.push(problem('response_prompt', 'Use at most 300 characters.'))
  }
  if (today && e.canDeadline && goal.deadlineDate && goal.deadlineDate < today) {
    found.push(problem('deadline_date', 'Choose a deadline that has not passed.'))
  }
  return found
}

export function groupProblems(draft: GroupDraft, today?: LocalDate): Problem[] {
  const sources = sourcesOf(draft.goals)
  return [
    ...identityProblems(draft),
    ...checkInProblems(draft.checkIn),
    ...orderedGoals(draft.goals).flatMap((goal, index) => goalProblems(goal, sources, today)
      .map((item) => problem(`goals.${index}.${item.path}`, `${goal.name.trim() || 'A goal'}: ${item.message}`))),
  ]
}

export function serverProblems(fields: FieldError[]): Problem[] {
  return fields.map((field) => problem(field.path, fieldMessage(field.code)))
}

// The first message for each path, for showing beside its field.
export function byPath(problems: Problem[]): Record<string, string> {
  const result: Record<string, string> = {}
  for (const item of problems) result[item.path] ??= item.message
  return result
}
