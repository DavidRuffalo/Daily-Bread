begin;

insert into auth.users (id, email) values
  ('dd00000d-0000-4000-8000-000000000001', 'history-owner@example.invalid'),
  ('dd00000d-0000-4000-8000-000000000002', 'history-member@example.invalid'),
  ('dd00000d-0000-4000-8000-000000000003', 'history-outsider@example.invalid');
select set_config('request.jwt.claim.sub', 'dd00000d-0000-4000-8000-000000000001', true);

set local role authenticated;
select public.create_group('Weekly history fixture', 'dd00000d-0000-4000-8000-000000000010');
reset role;

insert into public.group_members (group_id, user_id, role) values
  ('dd00000d-0000-4000-8000-000000000010', 'dd00000d-0000-4000-8000-000000000002', 'member');
insert into public.group_weekly_check_in_schedules (group_id, time_zone, revision, starts_at) values
  ('dd00000d-0000-4000-8000-000000000010', 'UTC', 1, '2000-01-03T00:00:00Z');

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd00000d-0000-4000-8000-000000000010';
  weekly_id constant uuid := 'dd00000d-0000-4000-8000-000000000020';
  owner_id constant uuid := 'dd00000d-0000-4000-8000-000000000001';
  initial_view jsonb := public.get_weekly_check_in(fixture_group);
  receipt jsonb;
  view jsonb;
begin
  perform public.submit_check_in(fixture_group, 'dd00000d-0000-4000-8000-000000000021', 'on_track', 'Ad hoc');
  view := public.get_weekly_check_in(fixture_group);
  assert view->>'state' = 'open' and view->>'my_check_in_id' is null,
    'an ad hoc post does not count for the current week';

  receipt := public.submit_weekly_check_in(
    fixture_group, weekly_id, (initial_view->'period'->>'opens_at')::timestamptz,
    initial_view->>'prompt', 'on_track', 'Weekly'
  );
  view := public.get_weekly_check_in(fixture_group);
  assert view->>'state' = 'submitted' and (view->>'my_check_in_id')::uuid = weekly_id;
  assert view->'period' = initial_view->'period';

  perform set_config('request.jwt.claim.sub', 'dd00000d-0000-4000-8000-000000000002', true);
  view := public.get_weekly_check_in(fixture_group);
  assert view->>'state' = 'open' and view->>'my_check_in_id' is null,
    'another member can see the post without inheriting completion';
  assert (select count(*) = 2 from public.group_check_in_history);
  assert (select weekly_period is null from public.group_check_in_history where note = 'Ad hoc');
  perform set_config('TimeZone', 'Asia/Tokyo', true);
  assert (select weekly_period from public.group_check_in_history where id = weekly_id) = receipt->'weekly_period',
    'history timestamps use the same UTC snapshot in another session zone';

  perform set_config('request.jwt.claim.sub', 'dd00000d-0000-4000-8000-000000000003', true);
  assert (select count(*) = 0 from public.group_check_in_history), 'outsiders cannot read any history';

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  view := public.set_weekly_check_in_schedule(fixture_group, 'pause', 1);
  assert view->>'state' = 'submitted' and (view->>'my_check_in_id')::uuid = weekly_id;
  assert view->>'pauses_at' is not null, 'an owner can still pause after submitting';
end;
$$;
reset role;

-- Advance the stored cutoff into the past without changing the historical answer.
update public.group_weekly_check_in_schedules set pauses_at = '2000-01-10T00:00:00Z';

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd00000d-0000-4000-8000-000000000010';
  historical public.group_check_in_history;
begin
  perform public.set_weekly_check_in_schedule(fixture_group, 'change_time_zone', 2, 'Asia/Tokyo');
  perform public.set_check_in_prompt(fixture_group, 'A new question');
  perform set_config('request.jwt.claim.sub', 'dd00000d-0000-4000-8000-000000000002', true);
  select * into strict historical from public.group_check_in_history where note = 'Weekly';
  assert historical.weekly_period->>'time_zone' = 'UTC';
  assert historical.prompt = 'Share how you are doing with your goals.';
  assert public.get_weekly_check_in(fixture_group)->>'my_check_in_id' is null;
end;
$$;
reset role;

delete from public.group_members where user_id = 'dd00000d-0000-4000-8000-000000000002';

set local role authenticated;
do $$
begin
  assert (select count(*) = 0 from public.group_check_in_history), 'former members lose history access';
end;
$$;
reset role;

set local role anon;
do $$
begin
  assert not has_table_privilege(current_user, 'public.group_check_in_history', 'select');
end;
$$;
reset role;

rollback;
