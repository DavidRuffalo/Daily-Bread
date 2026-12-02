begin;

-- Resolve one open period for a schedule at a specific server instant.
-- Readers and the weekly write path can use the same eligibility rule.
create function private.current_weekly_check_in_period(
  schedule public.group_weekly_check_in_schedules,
  at_time timestamptz
)
returns table (opens_at timestamptz, closes_at timestamptz, time_zone text)
language sql stable set search_path = ''
as $$
  select w.opens_at, w.closes_at, schedule.time_zone
  from private.weekly_check_in_window(at_time, schedule.time_zone) w
  where schedule.starts_at <= at_time
    and (schedule.pauses_at is null or at_time < schedule.pauses_at);
$$;

revoke all on function private.current_weekly_check_in_period(
  public.group_weekly_check_in_schedules, timestamptz
) from public, anon, authenticated;

create or replace function private.weekly_check_in_view(
  schedule public.group_weekly_check_in_schedules,
  can_manage boolean,
  prompt text,
  at_time timestamptz
)
returns jsonb
language plpgsql stable set search_path = '' set timezone = 'UTC'
as $$
declare
  view_state text;
  period jsonb;
begin
  if schedule.group_id is null then
    view_state := 'unscheduled';
  elsif schedule.starts_at is null or schedule.pauses_at <= at_time then
    view_state := 'paused';
  elsif schedule.starts_at > at_time then
    view_state := 'scheduled';
  else
    view_state := 'open';
    select jsonb_build_object(
      'opens_at', w.opens_at, 'closes_at', w.closes_at, 'time_zone', w.time_zone
    ) into period
    from private.current_weekly_check_in_period(schedule, at_time) w;
  end if;

  return jsonb_build_object(
    'can_manage', can_manage,
    'state', view_state,
    'time_zone', schedule.time_zone,
    'revision', schedule.revision,
    'next_opens_at', case when view_state = 'scheduled' then schedule.starts_at end,
    'pauses_at', case when view_state = 'open' then schedule.pauses_at end,
    'period', period,
    'prompt', prompt,
    'my_check_in_id', null
  );
end;
$$;

commit;
