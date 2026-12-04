// What a confirmed check-in changes on the loaded page, so the viewer sees it
// at once. Streaks and totals follow from the reload.
import type { CheckInResult, GroupPage } from '../api/types.ts'

export function applyCheckIn(page: GroupPage, result: CheckInResult): GroupPage {
  const { check_in: checkIn } = page
  if (checkIn.period?.date !== result.period_date) return page
  const answered = checkIn.me.answered || result.answer !== null
  const field = checkIn.widgets.participation_current
  const members = field?.members.map((member) => member.is_you ? { ...member, credited: true } : member)
  return {
    ...page,
    check_in: {
      ...checkIn,
      me: { credited: true, answered, answer_required: answered ? false : checkIn.me.answer_required },
      widgets: field && members
        ? {
            ...checkIn.widgets,
            participation_current: {
              ...field, members, credited: members.filter((member) => member.expected && member.credited).length,
            },
          }
        : checkIn.widgets,
    },
  }
}
