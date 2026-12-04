// Turns a failed request into what the interface should do about it, and holds
// every user message (TD-04 section 4.4). Copy is provisional.
import type { FieldError } from './types.ts'

export type ErrorKind =
  | 'signed_out'
  | 'forbidden' // not found, or not a member
  | 'invalid'
  | 'conflict'
  | 'uncertain' // the write may or may not have happened
  | 'unknown'

export type AppError = { kind: ErrorKind; key: string | null; message: string; fields: FieldError[] }

// Keys the server sends as the error detail.
export const errorMessages: Record<string, string> = {
  already_answered: 'You already answered this check-in.',
  already_completed: 'This is already recorded.',
  answer_not_accepted: 'This check-in does not take a written answer.',
  answer_required: 'Answer the question to check in.',
  config_changed: 'These settings changed elsewhere. Review them and save again.',
  correction_window_closed: 'That period has finished, so this record can no longer change.',
  date_changed: 'The day changed while you were here. Review and submit again.',
  deadline_past: 'Choose a deadline that has not passed.',
  goal_changed: 'This goal changed elsewhere. Review it and save again.',
  goal_closed: 'This goal is no longer accepting progress.',
  goal_definition_locked: 'This goal already has history. Archive it and start a new one.',
  goal_has_active_sprint: 'End the sprint linked to this goal first.',
  goal_set_mismatch: 'The goal list changed. Refresh and try again.',
  invalid_amount: 'Enter a valid amount.',
  invalid_answer: 'Use at most 1,000 characters.',
  invalid_body: 'Write between 1 and 2,000 characters.',
  invalid_featured: 'Feature an active shared goal.',
  invalid_kind: 'This goal does not support that action.',
  invalid_member: 'Choose a current member.',
  invalid_page: 'This page of the community could not be loaded.',
  invalid_parent: 'Reply to a post in this group.',
  invalid_patch: 'Include the settings to change.',
  invalid_post: 'Pin a top-level post.',
  invalid_range: 'Choose a shorter date range.',
  invalid_reaction: 'That reaction is not supported.',
  invalid_request: 'This request was incomplete. Refresh and try again.',
  invalid_response: 'Use at most 1,000 characters.',
  invalid_source: 'Link the sprint to an active shared goal.',
  invalid_type: 'Check this value.',
  log_on_source_goal: 'Record this on the goal the sprint is linked to.',
  no_open_period: 'No check-in is expected right now.',
  not_personalized: 'This goal has one target for everyone.',
  period_changed: 'A new check-in period started. Review and submit again.',
  personal_goals_disabled: 'This group does not allow new personal goals.',
  prompt_changed: 'The goal question changed. Review it and submit again.',
  question_changed: 'The check-in question changed. Review it and submit again.',
  routine_day_changed: 'A new day started. Review your routine before saving.',
  group_membership_changed: 'This membership changed. Review the member list before trying again.',
  prayer_request_withdrawn: 'This prayer request was withdrawn.',
  request_reused: 'This could not be saved as sent. Submit it again.',
  response_not_accepted: 'This goal does not take a written response.',
  response_required: 'Answer the goal question to record this.',
  target_locked: 'This target can no longer change.',
  target_out_of_bounds: 'Choose a target this goal allows.',
  time_zone_immutable: 'A group keeps the time zone it was created with.',
  unknown_field: 'This setting is not recognized.',
}

// Codes attached to individual configuration fields. `incompatible_widgets`
// arrives followed by a colon and the rejected keys.
export const fieldMessages: Record<string, string> = {
  deadline_past: 'Choose a deadline that has not passed.',
  duplicate: 'This appears more than once.',
  goals_not_supported: 'Goals cannot be set here.',
  incompatible: 'This does not fit the other choices.',
  incompatible_widgets: 'Some selected widgets do not fit this goal.',
  invalid: 'Check this value.',
  invalid_length: 'Check the length.',
  invalid_source: 'Link the sprint to an active shared goal.',
  invalid_type: 'Check this value.',
  not_applicable: 'This does not apply to the current choices.',
  out_of_range: 'Choose a value in range.',
  question_required: 'Write the question members will answer.',
  required: 'This is required.',
  source_mismatch: 'This must match the linked goal.',
  unknown_field: 'This setting is not recognized.',
}

export function fieldMessage(code: string): string {
  return fieldMessages[code.split(':')[0]] ?? fieldMessages.invalid
}

const kindMessages: Record<ErrorKind, string> = {
  signed_out: 'Your session ended. Sign in again.',
  forbidden: 'This was not found, or you are no longer a member.',
  invalid: 'Review what you entered.',
  conflict: 'Something changed. Refresh and try again.',
  uncertain: 'We could not confirm that. Your text is kept, and trying again is safe.',
  unknown: 'Something went wrong. Your text is kept.',
}

// Failures where the server may be unreachable or gave no definite answer.
const uncertainCodes = new Set(['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003', '40001', '40P01', '55P03', '57014'])

function parseFields(text: unknown): FieldError[] {
  if (typeof text !== 'string' || !text.startsWith('[')) return []
  try {
    const parsed: unknown = JSON.parse(text)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is FieldError =>
          typeof item?.path === 'string' && typeof item?.code === 'string')
      : []
  } catch {
    return []
  }
}

function classify(code: string, status: number | undefined): ErrorKind {
  if (status === 401 || code === 'PGRST301' || code === 'PGRST302' || code === 'PGRST303') return 'signed_out'
  if (code === '42501') return 'forbidden'
  if (code === '22023') return 'invalid'
  if (code === 'PT409') return 'conflict'
  if (!code || uncertainCodes.has(code) || status === 408 || status === 429 || (status ?? 0) >= 500) {
    return 'uncertain'
  }
  return 'unknown'
}

export function toAppError(error: unknown, status?: number): AppError {
  const source = (typeof error === 'object' && error !== null ? error : {}) as
    { code?: unknown; details?: unknown; hint?: unknown }
  const code = typeof source.code === 'string' ? source.code : ''
  const kind = classify(code, status)
  let key: string | null = code === 'PGRST202' || code === '42883' ? 'rpc_unavailable' : null
  let fields: FieldError[] = []
  if (kind === 'invalid' || kind === 'conflict') {
    // Creation sends the field list as the detail; edits send it as the hint.
    const inDetails = parseFields(source.details)
    fields = inDetails.length ? inDetails : parseFields(source.hint)
    key = inDetails.length ? inDetails[0].code.split(':')[0]
      : typeof source.details === 'string' && source.details ? source.details.split(':')[0] : null
  }
  const message = (key && (errorMessages[key] ?? fieldMessages[key])) || kindMessages[kind]
  return { kind, key, message, fields }
}

// A retry reuses its request id, so a write that already happened is not
// repeated. Only these failures mean the next attempt is a different request.
// No failure discards what the person typed.
export function needsNewRequestId(error: AppError): boolean {
  return error.key === 'request_reused' || error.key === 'date_changed' || error.key === 'period_changed'
}
