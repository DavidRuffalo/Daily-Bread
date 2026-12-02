begin;

insert into auth.users (id, email) values
  ('dd00000a-0000-4000-8000-000000000001', 'weekly-owner@example.invalid'),
  ('dd00000a-0000-4000-8000-000000000002', 'weekly-member@example.invalid'),
  ('dd00000a-0000-4000-8000-000000000003', 'weekly-outsider@example.invalid');

select set_config('request.jwt.claim.sub', 'dd00000a-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.create_group('Weekly fixture', 'dd00000a-0000-4000-8000-000000000010');
reset role;

insert into public.group_members (group_id, user_id, role) values
  ('dd00000a-0000-4000-8000-000000000010', 'dd00000a-0000-4000-8000-000000000002', 'member');

set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.get_weekly_check_in(uuid)', 'execute');
  assert not has_function_privilege(current_user, 'public.set_weekly_check_in_schedule(uuid,text,integer,text)', 'execute');
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd00000a-0000-4000-8000-000000000010';
  owner_id constant uuid := 'dd00000a-0000-4000-8000-000000000001';
  member_id constant uuid := 'dd00000a-0000-4000-8000-000000000002';
  outsider_id constant uuid := 'dd00000a-0000-4000-8000-000000000003';
  response jsonb;
  reason text;
  posted public.check_ins;
begin
  response := public.get_weekly_check_in(fixture_group);
  assert response->>'state' = 'unscheduled' and (response->>'can_manage')::boolean;
  assert response->>'revision' is null and response->>'period' is null;

  posted := public.submit_check_in(fixture_group, 'dd00000a-0000-4000-8000-000000000020', 'on_track', 'Ad hoc answer');
  assert posted.group_id = fixture_group, 'a group without settings can still post ad hoc';

  begin
    perform public.set_weekly_check_in_schedule(fixture_group, 'enable', null, '+03:00');
    raise exception 'a numeric offset is not a named zone';
  exception when invalid_parameter_value then null;
  end;

  response := public.set_weekly_check_in_schedule(fixture_group, 'enable', null, 'America/Chicago');
  assert response->>'state' = 'scheduled' and response->>'time_zone' = 'America/Chicago';
  assert (response->>'revision')::int = 1 and response->>'period' is null;
  assert (response->>'next_opens_at')::timestamptz > statement_timestamp();
  assert extract(isodow from (response->>'next_opens_at')::timestamptz at time zone 'America/Chicago') = 1;
  assert ((response->>'next_opens_at')::timestamptz at time zone 'America/Chicago')::time = time '00:00';

  begin
    perform public.set_weekly_check_in_schedule(fixture_group, 'enable', null, 'UTC');
    raise exception 'only the first enable can use a null revision';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'weekly_schedule_changed';
  end;

  begin
    perform public.set_weekly_check_in_schedule(fixture_group, 'change_time_zone', 1, 'UTC');
    raise exception 'a pending schedule must be paused before changing zones';
  exception when sqlstate 'PT409' then null;
  end;

  perform set_config('request.jwt.claim.sub', member_id::text, true);
  response := public.get_weekly_check_in(fixture_group);
  assert response->>'state' = 'scheduled' and not (response->>'can_manage')::boolean;
  begin
    perform public.set_weekly_check_in_schedule(fixture_group, 'pause', 1);
    raise exception 'members cannot change the schedule';
  exception when insufficient_privilege then null;
  end;
  assert not has_table_privilege(current_user, 'public.group_weekly_check_in_schedules', 'select');
  assert not has_table_privilege(current_user, 'public.group_weekly_check_in_schedules', 'update');

  perform set_config('request.jwt.claim.sub', outsider_id::text, true);
  begin
    perform public.get_weekly_check_in(fixture_group);
    raise exception 'outsiders cannot read the schedule';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_weekly_check_in_schedule(fixture_group, 'pause', 1);
    raise exception 'outsiders cannot change the schedule';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  response := public.set_weekly_check_in_schedule(fixture_group, 'pause', 1);
  assert response->>'state' = 'paused' and response->>'next_opens_at' is null;
  assert (response->>'revision')::int = 2;
  begin
    perform public.set_weekly_check_in_schedule(fixture_group, 'resume', 1);
    raise exception 'stale settings must be refreshed before editing';
  exception when sqlstate 'PT409' then null;
  end;
  response := public.set_weekly_check_in_schedule(fixture_group, 'change_time_zone', 2, 'UTC');
  assert response->>'state' = 'paused' and response->>'time_zone' = 'UTC';
  response := public.set_weekly_check_in_schedule(fixture_group, 'resume', 3);
  assert (response->>'revision')::int = 4 and response->>'state' = 'scheduled';
  assert (response->>'next_opens_at')::timestamptz =
    (date_trunc('week', statement_timestamp() at time zone 'UTC') + interval '1 week') at time zone 'UTC';
end;
$$;
reset role;

-- Arrange an open schedule using the current UTC week.
update public.group_weekly_check_in_schedules
set starts_at = date_trunc('week', statement_timestamp() at time zone 'UTC') at time zone 'UTC';

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd00000a-0000-4000-8000-000000000010';
  response jsonb;
begin
  response := public.get_weekly_check_in(fixture_group);
  assert response->>'state' = 'open' and response->'period'->>'time_zone' = 'UTC';

  response := public.set_weekly_check_in_schedule(fixture_group, 'pause', 4);
  assert response->>'state' = 'open', 'an active week stays open after requesting a pause';
  assert (response->>'pauses_at')::timestamptz = (response->'period'->>'closes_at')::timestamptz;

  begin
    perform public.set_weekly_check_in_schedule(fixture_group, 'pause', 5);
    raise exception 'an already pending pause must be rejected';
  exception when sqlstate 'PT409' then null;
  end;
end;
$$;
reset role;

do $$
declare
  schedule public.group_weekly_check_in_schedules;
  response jsonb;
begin
  select * into strict schedule from public.group_weekly_check_in_schedules;
  response := private.weekly_check_in_view(schedule, true, 'Question', schedule.pauses_at);
  assert response->>'state' = 'paused' and response->>'period' is null,
    'at the effective pause instant the previous week is closed';
end;
$$;


-- Fixed instants keep the boundary checks independent of the machine clock.
do $$
declare
  schedule public.group_weekly_check_in_schedules;
  response_chicago jsonb;
  response_tokyo jsonb;
begin
  select * into strict schedule from public.group_weekly_check_in_schedules;
  schedule.time_zone := 'America/Chicago';
  schedule.starts_at := '2026-03-02T06:00:00Z';
  schedule.pauses_at := null;

  perform set_config('TimeZone', 'America/Chicago', true);
  response_chicago := private.weekly_check_in_view(schedule, true, 'Question', '2026-03-02T06:00:00Z');
  perform set_config('TimeZone', 'Asia/Tokyo', true);
  response_tokyo := private.weekly_check_in_view(schedule, true, 'Question', '2026-03-02T06:00:00Z');
  assert response_chicago = response_tokyo, 'session time zones return the same UTC period';
  assert response_chicago->>'state' = 'open';
  assert (response_chicago->'period'->>'closes_at')::timestamptz = '2026-03-09T05:00:00Z',
    'spring daylight saving week is 167 hours';

  response_tokyo := private.weekly_check_in_view(schedule, true, 'Question', '2026-03-09T05:00:00Z');
  assert (response_tokyo->'period'->>'opens_at')::timestamptz = '2026-03-09T05:00:00Z',
    'at Monday midnight the next week is open';

  response_tokyo := private.weekly_check_in_view(schedule, true, 'Question', '2026-10-26T05:00:00Z');
  assert (response_tokyo->'period'->>'closes_at')::timestamptz = '2026-11-02T06:00:00Z',
    'fall daylight saving week is 169 hours';
end;
$$;

rollback;
