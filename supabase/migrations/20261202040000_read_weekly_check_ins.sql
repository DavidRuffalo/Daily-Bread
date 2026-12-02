begin;

create function private.weekly_period_snapshot(
  opens_at timestamptz, closes_at timestamptz, time_zone text
)
returns jsonb
language sql stable strict set search_path = '' set timezone = 'UTC'
as $$
  select jsonb_build_object('opens_at', opens_at, 'closes_at', closes_at, 'time_zone', time_zone);
$$;

-- The history view applies the reader's existing membership policy on check_ins.
revoke all on function private.weekly_period_snapshot(timestamptz, timestamptz, text)
from public, anon, authenticated;
grant execute on function private.weekly_period_snapshot(timestamptz, timestamptz, text)
to authenticated;

create view public.group_check_in_history with (security_invoker = true) as
select id, group_id, user_id, author_name, status, note, prompt, created_at,
  private.weekly_period_snapshot(weekly_opens_at, weekly_closes_at, weekly_time_zone) as weekly_period
from public.check_ins;

revoke all on public.group_check_in_history from public, anon, authenticated;
grant select on public.group_check_in_history to authenticated;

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
  my_check_in_id uuid;
begin
  if schedule.group_id is null then
    view_state := 'unscheduled';
  elsif schedule.starts_at is null or schedule.pauses_at <= at_time then
    view_state := 'paused';
  elsif schedule.starts_at > at_time then
    view_state := 'scheduled';
  else
    select private.weekly_period_snapshot(w.opens_at, w.closes_at, w.time_zone), c.id
    into period, my_check_in_id
    from private.current_weekly_check_in_period(schedule, at_time) w
    left join public.check_ins c on c.group_id = schedule.group_id
      and c.user_id = auth.uid() and c.weekly_opens_at = w.opens_at;
    view_state := case when my_check_in_id is null then 'open' else 'submitted' end;
  end if;

  return jsonb_build_object(
    'can_manage', can_manage,
    'state', view_state,
    'time_zone', schedule.time_zone,
    'revision', schedule.revision,
    'next_opens_at', case when view_state = 'scheduled' then schedule.starts_at end,
    'pauses_at', case when view_state in ('open', 'submitted') then schedule.pauses_at end,
    'period', period,
    'prompt', prompt,
    'my_check_in_id', my_check_in_id
  );
end;
$$;

-- Schedule action eligibility depends on the group's timing, independently
-- of whether the owner has answered.
create or replace function public.set_weekly_check_in_schedule(
  target_group_id uuid,
  action text,
  expected_revision integer,
  time_zone text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  schedule public.group_weekly_check_in_schedules;
  current_prompt text;
  at_time timestamptz;
  current_state text;
  next_monday timestamptz;
begin
  perform 1 from public.group_members
  where group_id = target_group_id and user_id = auth.uid() and role = 'owner'
  for share;
  if not found then
    raise exception 'Only the group owner can change the weekly schedule.' using errcode = '42501';
  end if;

  -- Serialize settings and prompt changes, including two attempts to enable.
  select check_in_prompt into strict current_prompt from public.groups
  where id = target_group_id for no key update;
  select * into schedule from public.group_weekly_check_in_schedules
  where group_id = target_group_id;
  at_time := clock_timestamp();

  if action is null or action not in ('enable', 'pause', 'resume', 'change_time_zone') then
    raise exception 'Choose a weekly schedule action.' using errcode = '22023';
  end if;
  if action in ('enable', 'change_time_zone') and not exists (
    select 1 from pg_catalog.pg_timezone_names
    where name = time_zone
      and name not like 'posix/%' and name not like 'right/%'
  ) then
    raise exception 'Choose a named time zone such as America/Chicago or UTC.' using errcode = '22023';
  end if;

  current_state := private.weekly_check_in_view(schedule, true, current_prompt, at_time)->>'state';
  if current_state = 'submitted' then
    current_state := 'open';
  end if;
  if schedule.revision is distinct from expected_revision or not (
    (action = 'enable' and current_state = 'unscheduled')
    or (action = 'pause' and current_state in ('scheduled', 'open') and schedule.pauses_at is null)
    or (action in ('resume', 'change_time_zone') and current_state = 'paused')
  ) then
    raise exception 'The weekly schedule has changed. Refresh it before making changes.'
      using errcode = 'PT409', detail = 'weekly_schedule_changed';
  end if;

  if action in ('enable', 'resume', 'pause') then
    select w.closes_at into next_monday
    from private.weekly_check_in_window(at_time, coalesce(schedule.time_zone, time_zone)) w;
  end if;

  if action = 'enable' then
    insert into public.group_weekly_check_in_schedules (group_id, time_zone, revision, starts_at)
    values (target_group_id, time_zone, 1, next_monday)
    returning * into schedule;
  else
    update public.group_weekly_check_in_schedules s
    set revision = s.revision + 1,
        time_zone = case when action = 'change_time_zone' then $4 else s.time_zone end,
        starts_at = case
          when action = 'resume' then next_monday
          when action = 'pause' and current_state = 'scheduled' then null
          else s.starts_at
        end,
        pauses_at = case
          when action = 'pause' and current_state = 'open' then next_monday
          when action in ('resume', 'pause') then null
          else s.pauses_at
        end
    where s.group_id = target_group_id
    returning * into schedule;
  end if;

  return private.weekly_check_in_view(schedule, true, current_prompt, at_time);
end;
$$;

commit;
