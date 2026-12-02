begin;

create schema if not exists private;

-- A missing row means the owner has never enabled a weekly schedule.
create table public.group_weekly_check_in_schedules (
  group_id uuid primary key references public.groups(id) on delete cascade,
  time_zone text not null,
  revision integer not null check (revision > 0),
  starts_at timestamptz,
  pauses_at timestamptz,
  check (pauses_at is null or (starts_at is not null and pauses_at > starts_at))
);

alter table public.group_weekly_check_in_schedules enable row level security;
revoke all on public.group_weekly_check_in_schedules from public, anon, authenticated;

create function private.weekly_check_in_window(at_time timestamptz, zone text)
returns table (opens_at timestamptz, closes_at timestamptz)
language sql stable strict set search_path = ''
as $$
  with local_week as (
    select date_trunc('week', at_time at time zone zone) as monday
  ), effective_week as (
    -- The local date can reach Monday before an ambiguous or skipped midnight
    -- resolves under PostgreSQL's named-zone conversion.
    select case when at_time < (monday at time zone zone)
      then monday - interval '1 week' else monday end as monday
    from local_week
  )
  select monday at time zone zone, (monday + interval '1 week') at time zone zone
  from effective_week;
$$;

create function private.weekly_check_in_view(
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
      'opens_at', w.opens_at, 'closes_at', w.closes_at, 'time_zone', schedule.time_zone
    ) into period
    from private.weekly_check_in_window(at_time, schedule.time_zone) w;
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

revoke all on function private.weekly_check_in_window(timestamptz, text) from public, anon, authenticated;
revoke all on function private.weekly_check_in_view(
  public.group_weekly_check_in_schedules, boolean, text, timestamptz
) from public, anon, authenticated;

create function public.get_weekly_check_in(target_group_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  result jsonb;
begin
  select private.weekly_check_in_view(s, gm.role = 'owner', g.check_in_prompt, statement_timestamp())
  into result
  from public.group_members gm
  join public.groups g on g.id = gm.group_id
  left join public.group_weekly_check_in_schedules s on s.group_id = g.id
  where gm.group_id = target_group_id and gm.user_id = auth.uid();

  if not found then
    raise exception 'You must belong to this group to view its weekly check-in.' using errcode = '42501';
  end if;
  return result;
end;
$$;

create function public.set_weekly_check_in_schedule(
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

revoke all on function public.get_weekly_check_in(uuid) from public, anon, authenticated;
revoke all on function public.set_weekly_check_in_schedule(uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.get_weekly_check_in(uuid) to authenticated;
grant execute on function public.set_weekly_check_in_schedule(uuid, text, integer, text) to authenticated;

commit;
