export type WeeklyPeriod = {
  opens_at: string
  closes_at: string
  time_zone: string
}

export type WeeklyView = {
  can_manage: boolean
  state: 'unscheduled' | 'scheduled' | 'paused' | 'open' | 'submitted'
  time_zone: string | null
  revision: number | null
  next_opens_at: string | null
  pauses_at: string | null
  period: WeeklyPeriod | null
  prompt: string
  my_check_in_id: string | null
}

export function weeklyDate(iso: string, timeZone: string, includeTime = true) {
  const options: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium',
    ...(includeTime ? { timeStyle: 'short' } : {}),
    timeZone,
  }

  try {
    return new Intl.DateTimeFormat(undefined, options).format(new Date(iso))
  } catch {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(iso)) + ' UTC'
  }
}
