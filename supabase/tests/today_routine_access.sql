begin;

insert into auth.users (id, email) values
  ('dd000015-0000-4000-8000-000000000001', 'routine-one@example.invalid'),
  ('dd000015-0000-4000-8000-000000000002', 'routine-two@example.invalid');

set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.get_today_routine(text)', 'execute');
  assert not has_function_privilege(current_user, 'public.set_today_habit(date,text,boolean)', 'execute');
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  first_account constant uuid := 'dd000015-0000-4000-8000-000000000001';
  second_account constant uuid := 'dd000015-0000-4000-8000-000000000002';
  routine_group constant uuid := 'dd000015-0000-4000-8000-000000000010';
  snapshot jsonb;
  today date;
  reason text;
begin
  perform set_config('request.jwt.claim.sub', first_account::text, true);
  assert not has_table_privilege(current_user, 'public.daily_habit_completions', 'select');
  assert not has_table_privilege(current_user, 'public.daily_habit_completions', 'insert');
  assert not has_schema_privilege(current_user, 'private', 'usage');

  snapshot := public.get_today_routine('America/Chicago');
  today := (snapshot->>'day')::date;
  assert snapshot->>'time_zone' = 'America/Chicago';
  assert jsonb_array_length(snapshot->'days') = 7;
  assert (snapshot->'days'->0->>'day')::date = today - 6;
  assert snapshot->'days'->6->'habits' = '[]'::jsonb;
  assert snapshot->>'checked_in_today' = 'false';
  assert public.get_today_routine('Asia/Tokyo')->>'time_zone' = 'America/Chicago',
    'another device keeps the account time zone';

  perform public.set_today_habit(today, 'pray', true);
  snapshot := public.set_today_habit(today, 'pray', true);
  assert snapshot->'days'->6->'habits' = '["pray"]'::jsonb, 'retrying a completion counts once';
  begin
    perform public.set_today_habit(today - 1, 'reflect', true);
    raise exception 'a stale page must not update a past day';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'routine_day_changed';
  end;
  begin
    perform public.set_today_habit(today, 'checkin', true);
    raise exception 'a group check-in must come from a post';
  exception when invalid_parameter_value then null;
  end;

  -- Today's group summary respects both the redesign credit ledger and historical posts.
  perform public.create_group_with_config(routine_group, '{"name":"Routine link test","time_zone":"UTC"}');
  perform public.check_in(routine_group, 'dd000015-0000-4000-8000-000000000021',
    (public.get_group_page(routine_group)#>>'{check_in,period,date}')::date);
  assert public.get_today_routine('UTC')->>'checked_in_today' = 'true',
    'credit from a redesigned one-tap check-in counts';
  perform set_config('request.jwt.claim.sub', second_account::text, true);
  assert public.get_today_routine('Invalid/Zone')->>'checked_in_today' = 'false',
    'another member cannot see this private routine activity';
  perform public.create_group('Legacy routine link test', 'dd000015-0000-4000-8000-000000000011');
  perform public.submit_check_in(
    'dd000015-0000-4000-8000-000000000011', 'dd000015-0000-4000-8000-000000000020', 'on_track', 'Group update'
  );
  assert public.get_today_routine('UTC')->>'checked_in_today' = 'true';

  perform set_config('request.jwt.claim.sub', second_account::text, true);
  snapshot := public.get_today_routine('Invalid/Zone');
  assert snapshot->>'time_zone' = 'UTC';
  assert snapshot->'days'->6->'habits' = '[]'::jsonb, 'another account cannot see the first account’s completion';
  assert snapshot->>'checked_in_today' = 'true', 'legacy check-ins still count';
  perform public.set_today_habit((snapshot->>'day')::date, 'read', true);

  perform set_config('request.jwt.claim.sub', first_account::text, true);
  snapshot := public.set_today_habit(today, 'pray', false);
  assert snapshot->'days'->6->'habits' = '[]'::jsonb, 'the member can undo their mark';
  assert public.set_today_habit(today, 'pray', false)->'days'->6->'habits' = '[]'::jsonb;
end;
$$;
reset role;

do $$
declare
  account_id constant uuid := 'dd000015-0000-4000-8000-000000000001';
  snapshot jsonb;
begin
  snapshot := private.today_routine_snapshot(account_id, 'America/Chicago', '2026-03-08T05:59:59Z');
  assert snapshot->>'day' = '2026-03-07';
  snapshot := private.today_routine_snapshot(account_id, 'America/Chicago', '2026-03-08T06:00:00Z');
  assert snapshot->>'day' = '2026-03-08';
  assert (snapshot->>'next_day_at')::timestamptz = '2026-03-09T05:00:00Z', 'spring-forward day lasts 23 hours';
  snapshot := private.today_routine_snapshot(account_id, 'America/Chicago', '2026-11-01T05:00:00Z');
  assert snapshot->>'day' = '2026-11-01';
  assert (snapshot->>'next_day_at')::timestamptz = '2026-11-02T06:00:00Z', 'fall-back day lasts 25 hours';
end;
$$;

rollback;
