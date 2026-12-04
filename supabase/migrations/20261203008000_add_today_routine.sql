begin;

alter table public.profiles add column routine_time_zone text;

create table public.daily_habit_completions (
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_day date not null,
  habit text not null check (habit in ('read', 'pray', 'reflect')),
  primary key (user_id, routine_day, habit)
);

alter table public.daily_habit_completions enable row level security;
revoke all on table public.daily_habit_completions from public, anon, authenticated;

-- Only the authenticated routine RPCs can read or change completion rows.
create function private.today_routine_snapshot(account_id uuid, zone_name text, as_of timestamptz)
returns jsonb
language sql stable set search_path = '' set timezone = 'UTC'
as $$
  with routine as (
    select (as_of at time zone zone_name)::date as day
  )
  select jsonb_build_object(
    'day', routine.day,
    'time_zone', zone_name,
    'server_now', as_of,
    'next_day_at', (routine.day + 1)::timestamp at time zone zone_name,
    'checked_in_today', exists (
      select 1 from public.check_in_credits c
      join public.group_members gm on gm.group_id = c.group_id and gm.user_id = account_id
      where c.user_id = account_id
        and c.credited_at >= (routine.day::timestamp at time zone zone_name)
        and c.credited_at < ((routine.day + 1)::timestamp at time zone zone_name)
    ) or exists (
      select 1 from public.check_ins c
      join public.group_members gm on gm.group_id = c.group_id and gm.user_id = account_id
      where c.user_id = account_id
        and c.created_at >= (routine.day::timestamp at time zone zone_name)
        and c.created_at < ((routine.day + 1)::timestamp at time zone zone_name)
    ),
    'days', (
      select jsonb_agg(jsonb_build_object(
        'day', routine.day - history.days_ago,
        'habits', coalesce((
          select jsonb_agg(completion.habit order by completion.habit)
          from public.daily_habit_completions completion
          where completion.user_id = account_id and completion.routine_day = routine.day - history.days_ago
        ), '[]'::jsonb)
      ) order by history.days_ago desc)
      from generate_series(0, 6) as history(days_ago)
    )
  )
  from routine;
$$;

create function public.get_today_routine(time_zone_hint text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  zone_name text;
begin
  if account_id is null then
    raise exception 'Sign in to view your routine.' using errcode = '42501';
  end if;

  select routine_time_zone into strict zone_name from public.profiles where id = account_id;
  if zone_name is null then
    -- The first successful device sets the account's routine time zone.
    update public.profiles
    set routine_time_zone = coalesce((
      select name from pg_catalog.pg_timezone_names
      where name = time_zone_hint and name not like 'posix/%' and name not like 'right/%'
    ), 'UTC')
    where id = account_id and routine_time_zone is null;
    select routine_time_zone into strict zone_name from public.profiles where id = account_id;
  end if;

  return private.today_routine_snapshot(account_id, zone_name, clock_timestamp());
end;
$$;

create function public.set_today_habit(expected_day date, habit_key text, is_completed boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  zone_name text;
  at_time timestamptz;
  current_day date;
begin
  if account_id is null then
    raise exception 'Sign in to update your routine.' using errcode = '42501';
  end if;
  if habit_key is null or habit_key not in ('read', 'pray', 'reflect') or is_completed is null then
    raise exception 'Choose a daily habit and its completion state.' using errcode = '22023';
  end if;

  -- Serialize writes for this account and resolve the day after acquiring the lock.
  select routine_time_zone into strict zone_name from public.profiles where id = account_id for update;
  at_time := clock_timestamp();
  current_day := (at_time at time zone zone_name)::date;
  if zone_name is null or expected_day is distinct from current_day then
    raise exception 'The routine day has changed. Refresh Today before saving.'
      using errcode = 'PT409', detail = 'routine_day_changed';
  end if;

  if is_completed then
    insert into public.daily_habit_completions (user_id, routine_day, habit)
    values (account_id, current_day, habit_key)
    on conflict (user_id, routine_day, habit) do nothing;
  else
    delete from public.daily_habit_completions
    where user_id = account_id and routine_day = current_day and habit = habit_key;
  end if;

  return private.today_routine_snapshot(account_id, zone_name, at_time);
end;
$$;

revoke all on function private.today_routine_snapshot(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.get_today_routine(text) from public, anon, authenticated;
revoke all on function public.set_today_habit(date, text, boolean) from public, anon, authenticated;
grant execute on function public.get_today_routine(text) to authenticated;
grant execute on function public.set_today_habit(date, text, boolean) to authenticated;

commit;
