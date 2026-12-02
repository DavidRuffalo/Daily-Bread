begin;

insert into auth.users (id, email) values
  ('dd00000c-0000-4000-8000-000000000001', 'weekly-post-owner@example.invalid'),
  ('dd00000c-0000-4000-8000-000000000002', 'weekly-post-member@example.invalid');

select set_config('request.jwt.claim.sub', 'dd00000c-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.create_group('Weekly answers fixture', 'dd00000c-0000-4000-8000-000000000010');
reset role;
insert into public.group_members (group_id, user_id, role) values
  ('dd00000c-0000-4000-8000-000000000010', 'dd00000c-0000-4000-8000-000000000002', 'member');
insert into public.group_weekly_check_in_schedules (group_id, time_zone, revision, starts_at) values
  ('dd00000c-0000-4000-8000-000000000010', 'UTC', 1, '2000-01-03T00:00:00Z');

set local role anon;
do $$
begin
  assert not has_function_privilege(
    current_user, 'public.submit_weekly_check_in(uuid,uuid,timestamptz,text,text,text)', 'execute'
  );
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd00000c-0000-4000-8000-000000000010';
  owner_id constant uuid := 'dd00000c-0000-4000-8000-000000000001';
  member_id constant uuid := 'dd00000c-0000-4000-8000-000000000002';
  owner_post constant uuid := 'dd00000c-0000-4000-8000-000000000020';
  member_post constant uuid := 'dd00000c-0000-4000-8000-000000000021';
  other_post constant uuid := 'dd00000c-0000-4000-8000-000000000022';
  ad_hoc_post constant uuid := 'dd00000c-0000-4000-8000-000000000023';
  view jsonb := public.get_weekly_check_in(fixture_group);
  week_opening timestamptz := (view->'period'->>'opens_at')::timestamptz;
  original_prompt text := view->>'prompt';
  updated_prompt constant text := 'What will you try this week?';
  answer jsonb;
  replay jsonb;
  reason text;
begin
  begin
    perform public.submit_weekly_check_in(fixture_group, owner_post, week_opening - interval '1 day', original_prompt, 'on_track', 'Owner note');
    raise exception 'a previous opening must be rejected';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'weekly_period_closed';
  end;

  perform public.set_check_in_prompt(fixture_group, updated_prompt);
  begin
    perform public.submit_weekly_check_in(fixture_group, owner_post, week_opening, original_prompt, 'on_track', 'Owner note');
    raise exception 'a stale question must be rejected';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'weekly_prompt_changed';
  end;

  answer := public.submit_weekly_check_in(fixture_group, owner_post, week_opening, updated_prompt, 'on_track', 'Owner note');
  assert (answer->>'id')::uuid = owner_post and answer->>'prompt' = updated_prompt;
  assert answer->'weekly_period' = view->'period', 'receipt snapshots the group period and zone';
  assert (answer->>'created_at')::timestamptz >= week_opening;

  begin
    perform public.submit_weekly_check_in(fixture_group, other_post, week_opening, updated_prompt, 'on_track', 'Second answer');
    raise exception 'the owner can only post one answer this week';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'weekly_already_submitted';
  end;

  begin
    perform public.submit_weekly_check_in(fixture_group, owner_post, week_opening, updated_prompt, 'on_track', 'Changed answer');
    raise exception 'reusing an ID with changed fields must fail';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'weekly_request_conflict';
  end;

  perform public.submit_check_in(fixture_group, ad_hoc_post, 'on_track', 'Ad hoc note');
  assert (select weekly_opens_at is null from public.check_ins where id = ad_hoc_post);
  begin
    perform public.submit_check_in(fixture_group, owner_post, 'on_track', 'Owner note', updated_prompt);
    raise exception 'ad hoc retries must not return weekly posts';
  exception when unique_violation then null;
  end;

  perform set_config('request.jwt.claim.sub', member_id::text, true);
  perform public.submit_weekly_check_in(fixture_group, member_post, week_opening, updated_prompt, 'needs_support', 'Member note');
  assert (select count(*) = 2 from public.check_ins where weekly_opens_at = week_opening),
    'two different group members can each answer once';

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform public.set_check_in_prompt(fixture_group, 'Another question');
  replay := public.submit_weekly_check_in(fixture_group, owner_post, week_opening, updated_prompt, 'on_track', ' Owner note ');
  assert replay = answer, 'a matching retry returns the original snapshot after a prompt edit';
end;
$$;
reset role;

-- Arrange the paused state without waiting for the clock to reach Monday.
update public.group_weekly_check_in_schedules
set pauses_at = '2000-01-10T00:00:00Z';
delete from public.group_members where user_id = 'dd00000c-0000-4000-8000-000000000002';

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd00000c-0000-4000-8000-000000000010';
  owner_post constant uuid := 'dd00000c-0000-4000-8000-000000000020';
  member_post constant uuid := 'dd00000c-0000-4000-8000-000000000021';
  saved public.check_ins;
  answer jsonb;
begin
  select * into strict saved from public.check_ins where id = owner_post;
  answer := public.submit_weekly_check_in(fixture_group, owner_post, saved.weekly_opens_at, saved.prompt, saved.status, saved.note);
  assert answer->>'prompt' = saved.prompt and (answer->'weekly_period'->>'closes_at')::timestamptz = saved.weekly_closes_at,
    'the exact retry succeeds after the schedule has closed';

  perform set_config('request.jwt.claim.sub', 'dd00000c-0000-4000-8000-000000000002', true);
  begin
    perform public.submit_weekly_check_in(fixture_group, member_post, saved.weekly_opens_at, saved.prompt, 'needs_support', 'Member note');
    raise exception 'a former member cannot replay a committed answer';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
