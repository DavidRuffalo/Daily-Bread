-- Shared-goal authority, cross-group ids, order, feature and creation with goals
-- (TD-01 sections 5.2 and 6). Group 10: owner 1, member 2, former member 3.
-- Group 20: owner 4. User 9 is an outsider. 2027-01-04 is a Monday.
begin;
select test.users(1, 2, 3, 4, 9);
select test.group_at(10, 1, '2027-01-04 09:00-06', '{"goals":[
  {"id":"ee000000-0000-4000-8000-000000000801","name":"Run","method":"add","rhythm":"weekly","unit":"miles","target":10},
  {"id":"ee000000-0000-4000-8000-000000000802","name":"Sprint","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000801","collective_target":50}],
  "featured_goal_id":"ee000000-0000-4000-8000-000000000802"}');
select test.join_at(test.id(10), m, '2027-01-04 09:30-06') from unnest(array[2, 3]) m;
select test.leave_at(test.id(10), 3, '2027-01-04 09:45-06');
select test.group_at(20, 4, '2027-01-04 09:00-06', '{"goals":[
  {"id":"ee000000-0000-4000-8000-000000000820","name":"Elsewhere","method":"add","rhythm":"weekly","unit":"miles","target":1}]}');

do $$
declare
  page jsonb;
  config jsonb;
  actor integer;
begin
  -- Creation with goals: order, featured flag, and a safe retry.
  perform test.sign_in(test.id(1));
  page := private.get_group_page_at(test.id(10), '2027-01-04 10:00-06');
  assert jsonb_path_query_array(page, '$.goals[*].name') = '["Run", "Sprint"]';
  assert jsonb_path_query_array(page, '$.goals[*].featured') = '[false, true]';
  perform test.group_at(10, 1, '2027-01-04 11:00-06', '{"goals":[
    {"id":"ee000000-0000-4000-8000-000000000801","name":"Run","method":"add","rhythm":"weekly","unit":"miles","target":10},
    {"id":"ee000000-0000-4000-8000-000000000802","name":"Sprint","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000801","collective_target":50}],
    "featured_goal_id":"ee000000-0000-4000-8000-000000000802"}');
  assert (select count(*) = 2 from public.goals where group_id = test.id(10));
  perform test.fails(
    $q$select test.group_at(10, 1, '2027-01-04 11:00-06', '{"goals":[]}')$q$, 'PT409', 'request_reused');
  -- A past deadline refuses the whole group.
  perform test.fails(
    $q$select test.group_at(30, 1, '2027-01-04 11:00-06', '{"goals":[
      {"id":"ee000000-0000-4000-8000-000000000830","name":"Late","method":"complete","rhythm":"one_time","deadline_date":"2027-01-01"}]}')$q$,
    '22023', 'deadline_past');
  assert not exists (select 1 from public.groups where id = test.id(30));

  -- Members, former members and outsiders manage nothing shared.
  foreach actor in array array[2, 3, 4, 9] loop
    perform test.fails(format(
      $q$select test.goal_at(803, 10, %s, '2027-01-04 12:00-06', '{"name":"No","method":"complete","rhythm":"daily"}')$q$,
      actor), '42501');
    perform test.sign_in(test.id(actor));
    perform test.fails(
      $q$select private.save_goal_at(test.id(801), test.id(10), 1, '{"name":"No"}', '2027-01-04 12:00-06')$q$, '42501');
    perform test.fails($q$select private.archive_goal_at(test.id(802), 1, '2027-01-04 12:00-06')$q$, '42501');
    perform test.fails(
      $q$select private.arrange_goals_at(test.id(10), 1, array[test.id(802), test.id(801)], null, '2027-01-04 12:00-06')$q$,
      '42501');
  end loop;
  foreach actor in array array[3, 4, 9] loop
    perform test.fails(format(
      $q$select test.record_at(801, %s, '2027-01-04 12:00-06', 'add', 1)$q$, actor), '42501');
    perform test.sign_in(test.id(actor));
    perform test.fails($q$select private.set_my_goal_target_at(test.id(801), 3, '2027-01-04 12:00-06')$q$, '42501');
    perform test.fails(
      $q$select private.get_goal_history_at(test.id(801), null, null, null, '2027-01-04 12:00-06')$q$, '42501');
  end loop;

  -- Another group's ids are refused, whether or not they exist.
  perform test.sign_in(test.id(1));
  perform test.fails(
    $q$select private.save_goal_at(test.id(820), test.id(10), 1, '{"name":"No"}', '2027-01-04 12:00-06')$q$, '42501');
  perform test.fails(
    $q$select private.save_goal_at(test.id(899), test.id(10), 1, '{"name":"No"}', '2027-01-04 12:00-06')$q$, '42501');
  perform test.fails(
    $q$select test.goal_at(820, 10, 1, '2027-01-04 12:00-06', '{"name":"Elsewhere","method":"add","rhythm":"weekly","unit":"miles","target":1}')$q$,
    'PT409', 'request_reused');
  perform test.fails(
    $q$select test.goal_at(804, 10, 1, '2027-01-04 12:00-06', '{"name":"S","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000820","collective_target":5}')$q$,
    '22023', 'invalid_source');
  perform test.fails($q$select private.archive_goal_at(test.id(820), 1, '2027-01-04 12:00-06')$q$, '42501');
  perform test.fails(
    $q$select private.arrange_goals_at(test.id(10), 1, array[test.id(801), test.id(820)], null, '2027-01-04 12:00-06')$q$,
    '22023', 'goal_set_mismatch');
  perform test.fails(
    $q$select private.arrange_goals_at(test.id(10), 1, array[test.id(801), test.id(802)], test.id(820), '2027-01-04 12:00-06')$q$,
    '22023', 'invalid_featured');

  -- Revisions: a stale edit is refused, a repeated one succeeds.
  perform private.save_goal_at(test.id(801), test.id(10), 1, '{"name":"Run far"}', '2027-01-04 12:00-06');
  perform private.save_goal_at(test.id(801), test.id(10), 1, '{"name":"Run far"}', '2027-01-04 12:01-06');
  assert (select revision = 2 from public.goals where id = test.id(801));
  perform test.fails(
    $q$select private.save_goal_at(test.id(801), test.id(10), 1, '{"name":"Walk"}', '2027-01-04 12:02-06')$q$,
    'PT409', 'goal_changed');
  perform test.fails(
    $q$select private.save_goal_at(test.id(801), test.id(10), 2, '{"scope":"personal"}', '2027-01-04 12:02-06')$q$,
    'PT409', 'goal_definition_locked');

  -- Scenario 27: reorder and feature, then clear the feature.
  config := private.arrange_goals_at(
    test.id(10), 1, array[test.id(802), test.id(801)], test.id(801), '2027-01-04 12:05-06');
  assert config ->> 'featured_goal_id' = test.id(801)::text;
  assert jsonb_path_query_array(config, '$.goals[*].name') = '["Sprint", "Run far"]';
  perform private.arrange_goals_at(
    test.id(10), 1, array[test.id(802), test.id(801)], test.id(801), '2027-01-04 12:06-06');
  perform test.fails(
    $q$select private.arrange_goals_at(test.id(10), 1, array[test.id(802), test.id(801)], null, '2027-01-04 12:07-06')$q$,
    'PT409', 'config_changed');
  config := private.arrange_goals_at(
    test.id(10), 2, array[test.id(802), test.id(801)], null, '2027-01-04 12:08-06');
  assert config ->> 'featured_goal_id' is null;

  -- Archiving the featured goal clears the feature and is safe to repeat.
  perform private.arrange_goals_at(
    test.id(10), 3, array[test.id(802), test.id(801)], test.id(802), '2027-01-04 12:09-06');
  perform private.archive_goal_at(test.id(802), 1, '2027-01-04 12:10-06');
  perform private.archive_goal_at(test.id(802), 1, '2027-01-04 12:11-06');
  assert (select featured_goal_id is null from public.groups where id = test.id(10));
  perform test.fails(
    $q$select private.save_goal_at(test.id(802), test.id(10), 2, '{"name":"Back"}', '2027-01-04 12:12-06')$q$,
    'PT409', 'goal_closed');
end;
$$;

-- The public functions end to end, as a signed-in browser would call them.
set local role authenticated;
select test.sign_in(test.id(9));

do $$
declare
  grp constant uuid := test.id(40);
  goal constant uuid := test.id(840);
  today date;
  result jsonb;
begin
  perform public.create_group_with_config(grp, '{"name":"Live","time_zone":"Asia/Tokyo"}');
  result := public.save_goal(goal, grp, null,
    '{"name":"Words","method":"add","rhythm":"daily","unit":"words","target":100,"personalized":true}');
  assert result ->> 'name' = 'Words' and (result ->> 'can_manage')::boolean;
  result := public.set_my_goal_target(goal, 20);
  assert (result -> 'me' ->> 'target')::numeric = 20, result::text;
  today := (public.get_group_page(grp) ->> 'today')::date;
  result := public.record_goal_activity(goal, test.id(841), today, 'add', 25);
  assert result ->> 'check_in_credited' is not null and (result -> 'goal' -> 'me' ->> 'met')::boolean,
    result::text;
  assert jsonb_array_length(public.get_goal_history(goal) -> 'records') = 1;
  perform public.void_goal_activity(test.id(841));
  assert jsonb_array_length(public.get_goal_history(goal) -> 'records') = 0;
  perform public.arrange_goals(grp, 1, array[goal], goal);
  assert (public.get_group_page(grp) -> 'goals' -> 0 ->> 'featured')::boolean;
  assert public.archive_goal(goal, 1) ->> 'archived_at' is not null;
end;
$$;

select test.fails('select * from public.goals', '42501');
select test.fails('select * from public.goal_activity', '42501');
select test.sign_in(null);
select test.fails($q$select public.save_goal(test.id(1), test.id(2), null, '{}')$q$, '42501');
select test.fails('select public.archive_goal(test.id(1), 1)', '42501');
select test.fails($q$select public.arrange_goals(test.id(1), 1, '{}')$q$, '42501');
select test.fails('select public.set_my_goal_target(test.id(1), 1)', '42501');
select test.fails($q$select public.record_goal_activity(test.id(1), test.id(2), current_date, 'complete')$q$, '42501');
select test.fails('select public.void_goal_activity(test.id(1))', '42501');
select test.fails('select public.get_goal_history(test.id(1))', '42501');
reset role;

rollback;
