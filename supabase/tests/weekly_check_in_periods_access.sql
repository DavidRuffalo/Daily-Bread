begin;

-- A synthetic schedule exercises the same period resolver used by the API.
do $$
declare
  schedule public.group_weekly_check_in_schedules;
  opening constant timestamptz := '2026-03-02T06:00:00Z';
  closing constant timestamptz := '2026-03-09T05:00:00Z';
  period record;
begin
  schedule.group_id := 'dd00000b-0000-4000-8000-000000000010';
  schedule.time_zone := 'America/Chicago';
  schedule.revision := 1;

  assert not exists (
    select 1 from private.current_weekly_check_in_period(schedule, opening)
  ), 'a canceled start has no period';

  schedule.starts_at := opening;
  assert not exists (
    select 1 from private.current_weekly_check_in_period(schedule, opening - interval '1 microsecond')
  ), 'a pending start has no period one microsecond before the opening';

  select * into strict period
    from private.current_weekly_check_in_period(schedule, opening);
  assert period.opens_at = opening and period.closes_at = closing, 'the opening is inclusive';
  assert period.closes_at - period.opens_at = interval '167 hours';

  select * into strict period
    from private.current_weekly_check_in_period(schedule, closing - interval '1 microsecond');
  assert period.opens_at = opening, 'the first period is active until the closing instant';

  select * into strict period
    from private.current_weekly_check_in_period(schedule, closing);
  assert period.opens_at = closing, 'a running schedule opens the next period at the closing instant';

  schedule.pauses_at := closing;
  assert exists (
    select 1 from private.current_weekly_check_in_period(schedule, closing - interval '1 microsecond')
  ), 'a pending pause preserves the last instant of the current period';
  assert not exists (
    select 1 from private.current_weekly_check_in_period(schedule, closing)
  ), 'a pause at closing leaves no open period';

  schedule.time_zone := 'Asia/Tokyo';
  assert not exists (
    select 1 from private.current_weekly_check_in_period(schedule, closing)
  ), 'changing the zone while paused leaves the schedule paused';

  schedule.pauses_at := null;
  schedule.starts_at := '2026-03-15T15:00:00Z';
  assert not exists (
    select 1 from private.current_weekly_check_in_period(schedule, '2026-03-15T14:59:59.999999Z')
  ), 'resuming waits for the saved opening in the changed zone';
  select * into strict period
    from private.current_weekly_check_in_period(schedule, '2026-03-15T15:00:00Z');
  assert period.opens_at = schedule.starts_at and period.time_zone = 'Asia/Tokyo';

  schedule.time_zone := 'America/Chicago';
  schedule.starts_at := opening;
  select * into strict period
    from private.current_weekly_check_in_period(schedule, '2026-10-26T05:00:00Z');
  assert period.closes_at = '2026-11-02T06:00:00Z' and period.closes_at - period.opens_at = interval '169 hours';
end;
$$;

rollback;
