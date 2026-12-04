begin;

insert into auth.users (id, email) values
  ('dd000016-0000-4000-8000-000000000001', 'challenge-one@example.invalid'),
  ('dd000016-0000-4000-8000-000000000002', 'challenge-two@example.invalid');

set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.get_scripture_challenge()', 'execute');
  assert not has_function_privilege(current_user, 'public.set_scripture_challenge(date,boolean)', 'execute');
end;
$$;
reset role;

insert into public.daily_habit_completions (user_id, routine_day, habit) values
  ('dd000016-0000-4000-8000-000000000001', (now() at time zone 'UTC')::date - 4, 'read'),
  ('dd000016-0000-4000-8000-000000000001', (now() at time zone 'UTC')::date - 3, 'read'),
  ('dd000016-0000-4000-8000-000000000001', (now() at time zone 'UTC')::date - 1, 'read'),
  ('dd000016-0000-4000-8000-000000000001', (now() at time zone 'UTC')::date + 1, 'read');

set local role authenticated;
do $$
declare
  first_account constant uuid := 'dd000016-0000-4000-8000-000000000001';
  second_account constant uuid := 'dd000016-0000-4000-8000-000000000002';
  today date;
  snapshot jsonb;
begin
  assert not has_table_privilege(current_user, 'public.daily_challenge_enrollments', 'select');
  assert not has_table_privilege(current_user, 'public.daily_challenge_enrollments', 'insert');
  assert not has_schema_privilege(current_user, 'private', 'usage');
  perform set_config('request.jwt.claim.sub', first_account::text, true);
  today := (public.get_today_routine('UTC')->>'day')::date;

  snapshot := public.get_scripture_challenge();
  assert snapshot->>'joined_on' is null and (snapshot->>'completed_days')::int = 0;
  snapshot := public.set_scripture_challenge(today, true);
  assert (snapshot->>'joined_on')::date = today;
  assert (snapshot->>'completed_days')::int = 0, 'earlier Scripture days are excluded';
  perform public.set_today_habit(today, 'pray', true);
  assert (public.get_scripture_challenge()->>'completed_days')::int = 0, 'prayer is tracked separately';

  perform public.set_today_habit(today, 'read', true);
  perform public.set_today_habit(today, 'read', true);
  snapshot := public.set_scripture_challenge(today, true);
  assert (snapshot->>'joined_on')::date = today and (snapshot->>'completed_days')::int = 1;
  begin
    perform public.set_scripture_challenge(today - 1, false);
    raise exception 'a stale request must not alter the enrollment';
  exception when sqlstate 'PT409' then null;
  end;

  perform set_config('request.jwt.claim.sub', second_account::text, true);
  perform public.get_today_routine('UTC');
  assert public.get_scripture_challenge()->>'joined_on' is null, 'enrollments are personal';
  snapshot := public.set_scripture_challenge(today, true);
  assert (snapshot->>'completed_days')::int = 0, 'a challenge only counts its member’s activity';

  perform set_config('request.jwt.claim.sub', first_account::text, true);
  snapshot := public.set_scripture_challenge(today, false);
  assert snapshot->>'joined_on' is null and (snapshot->>'completed_days')::int = 0;
  assert public.get_today_routine('UTC')->'days'->6->'habits' = '["pray","read"]'::jsonb,
    'leaving the challenge preserves routine history';
  assert (public.set_scripture_challenge(today, true)->>'completed_days')::int = 1,
    'an existing Scripture mark on the join date counts';
end;
$$;
reset role;

update public.daily_challenge_enrollments
set started_on = (now() at time zone 'UTC')::date - 3
where user_id = 'dd000016-0000-4000-8000-000000000001';

set local role authenticated;
do $$
declare
  today date;
  snapshot jsonb;
begin
  perform set_config('request.jwt.claim.sub', 'dd000016-0000-4000-8000-000000000001', true);
  today := (public.get_today_routine('UTC')->>'day')::date;
  snapshot := public.get_scripture_challenge();
  assert (snapshot->>'completed_days')::int = 3,
    'a skipped day does not reset progress and dates outside the challenge are excluded';
  snapshot := public.set_scripture_challenge(today, true);
  assert (snapshot->>'joined_on')::date = today - 3 and (snapshot->>'completed_days')::int = 3,
    'a repeat join preserves the initial date and progress';
  perform public.set_today_habit(today, 'read', false);
  assert (public.get_scripture_challenge()->>'completed_days')::int = 2, 'undoing a reading mark updates the challenge';
end;
$$;
reset role;

rollback;
