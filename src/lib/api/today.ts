import type { Call } from './client.ts'

export type DailyHabit = 'read' | 'pray' | 'reflect'

export type TodayRoutine = {
  day: string
  time_zone: string
  server_now: string
  next_day_at: string
  checked_in_today: boolean
  days: { day: string; habits: DailyHabit[] }[]
}

export type Challenge = { joined_on: string | null; completed_days: number }

export function todayApi(call: Call) {
  return {
    getTodayRoutine: (args: { time_zone_hint: string }, signal?: AbortSignal) =>
      call<TodayRoutine>('get_today_routine', args, signal),
    setTodayHabit: (args: { expected_day: string; habit_key: DailyHabit; is_completed: boolean }, signal?: AbortSignal) =>
      call<TodayRoutine>('set_today_habit', args, signal),
    getScriptureChallenge: (signal?: AbortSignal) =>
      call<Challenge>('get_scripture_challenge', {}, signal),
    setScriptureChallenge: (args: { expected_day: string; joined: boolean }, signal?: AbortSignal) =>
      call<Challenge>('set_scripture_challenge', args, signal),
  }
}
