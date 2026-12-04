begin;

create table public.daily_challenge_enrollments (
  user_id uuid not null references auth.users(id) on delete cascade,
  challenge text not null check (challenge = 'scripture_seven_days'),
  started_on date not null,
  primary key (user_id, challenge)
);

alter table public.daily_challenge_enrollments enable row level security;
revoke all on table public.daily_challenge_enrollments from public, anon, authenticated;

create function private.scripture_challenge_snapshot(account_id uuid, current_day date)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'joined_on', enrollment.started_on,
    'completed_days', (
      select count(*) from public.daily_habit_completions completion
      where completion.user_id = account_id and completion.habit = 'read'
        and completion.routine_day between enrollment.started_on and current_day
    )
  )
  from (values (account_id)) as member(id)
  left join public.daily_challenge_enrollments enrollment
    on enrollment.user_id = member.id and enrollment.challenge = 'scripture_seven_days';
$$;

create function public.get_scripture_challenge()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  zone_name text;
begin
  if account_id is null then
    raise exception 'Sign in to view your challenge.' using errcode = '42501';
  end if;
  select routine_time_zone into strict zone_name from public.profiles where id = account_id;
  return private.scripture_challenge_snapshot(account_id, (clock_timestamp() at time zone zone_name)::date);
end;
$$;

create function public.set_scripture_challenge(expected_day date, joined boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  zone_name text;
  current_day date;
begin
  if account_id is null then
    raise exception 'Sign in to update your challenge.' using errcode = '42501';
  end if;
  if joined is null then
    raise exception 'Choose whether to join the challenge.' using errcode = '22023';
  end if;

  select routine_time_zone into strict zone_name from public.profiles where id = account_id for update;
  current_day := (clock_timestamp() at time zone zone_name)::date;
  if zone_name is null or expected_day is distinct from current_day then
    raise exception 'The routine day has changed. Refresh Today before saving.'
      using errcode = 'PT409', detail = 'routine_day_changed';
  end if;

  if joined then
    insert into public.daily_challenge_enrollments (user_id, challenge, started_on)
    values (account_id, 'scripture_seven_days', current_day)
    on conflict (user_id, challenge) do nothing;
  else
    delete from public.daily_challenge_enrollments
    where user_id = account_id and challenge = 'scripture_seven_days';
  end if;

  return private.scripture_challenge_snapshot(account_id, current_day);
end;
$$;

revoke all on function private.scripture_challenge_snapshot(uuid, date) from public, anon, authenticated;
revoke all on function public.get_scripture_challenge() from public, anon, authenticated;
revoke all on function public.set_scripture_challenge(date, boolean) from public, anon, authenticated;
grant execute on function public.get_scripture_challenge() to authenticated;
grant execute on function public.set_scripture_challenge(date, boolean) to authenticated;

commit;
