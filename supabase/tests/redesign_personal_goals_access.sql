-- Personal goals: independently owned, visible to every current member and
-- controlled only by their creator (TD-01 sections 5.2, 7.4, 7.5 and 11).
-- 2027-01-04 is a Monday; Chicago is UTC-6. User 9 is an outsider.
begin;
select test.users(1, 2, 3, 9);
select test.group_at(10, 1, '2027-01-04 09:00-06');
select test.join_at(test.id(10), m, '2027-01-04 09:30-06') from unnest(array[2, 3]) m;

create function pg_temp.personal(name text) returns jsonb
language sql
as $$ select jsonb_build_object('name', name, 'scope', 'personal', 'method', 'add',
  'rhythm', 'daily', 'unit', 'pages', 'target', 5) $$;

create function pg_temp.page(viewer integer, at_time timestamptz) returns jsonb
language plpgsql
as $$
begin
  perform test.sign_in(test.id(viewer));
  return private.get_group_page_at(test.id(10), at_time);
end;
$$;

do $$
begin
  perform test.fails(
    $q$select test.goal_at(701, 10, 2, '2027-01-04 10:00-06', pg_temp.personal('Mine'))$q$,
    'PT409', 'personal_goals_disabled');
  perform test.sign_in(test.id(1));
  perform private.update_group_settings_at(
    test.id(10), 1, '{"personal_goals_allowed":true}', '2027-01-04 10:00-06');
  perform test.fails(
    $q$select test.goal_at(701, 10, 9, '2027-01-04 10:05-06', pg_temp.personal('Outsider'))$q$, '42501');
end;
$$;

select test.goal_at(701, 10, 2, '2027-01-04 10:05-06', pg_temp.personal('Two'));
select test.goal_at(702, 10, 3, '2027-01-04 10:05-06', pg_temp.personal('Three'));
select test.goal_at(703, 10, 1, '2027-01-04 10:05-06', pg_temp.personal('Owner'));
select test.goal_at(710, 10, 1, '2027-01-04 10:10-06',
  '{"name":"Shared","method":"add","rhythm":"daily","unit":"pages","target":5,"widgets":["accomplishments_group"]}');
-- A retry returns the goal; the same id with another definition does not.
select test.goal_at(701, 10, 2, '2027-01-04 10:15-06', pg_temp.personal('Two'));
select test.fails(
  $q$select test.goal_at(701, 10, 2, '2027-01-04 10:15-06', pg_temp.personal('Changed'))$q$,
  'PT409', 'request_reused');
select test.fails(
  $q$select test.goal_at(701, 10, 3, '2027-01-04 10:15-06', pg_temp.personal('Two'))$q$,
  'PT409', 'request_reused');
select test.fails(
  $q$select test.goal_at(704, 10, 2, '2027-01-04 10:15-06',
    pg_temp.personal('Group metric') || '{"widgets":["accomplishments_group"]}')$q$, '22023');
select test.fails(
  $q$select test.goal_at(704, 10, 1, '2027-01-04 10:15-06',
    '{"name":"Sprint","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000701","collective_target":9}')$q$,
  '22023', 'invalid_source');

select test.record_at(701, 2, '2027-01-05 12:00-06', 'add', 40);
select test.record_at(710, 3, '2027-01-05 12:00-06', 'add', 3);

do $$
declare
  record_id uuid;
  page jsonb;
  history jsonb;
  actor integer;
begin
  select a.id into strict record_id from public.goal_activity a where a.goal_id = test.id(701);
  -- Personal activity earns check-in credit and feeds no group number.
  assert exists (select 1 from public.check_in_credits c
    where c.group_id = test.id(10) and c.user_id = test.id(2));
  assert (test.goal_view(710, 1, '2027-01-05 13:00-06') -> 'widgets'
    -> 'accomplishments_group' ->> 'total')::numeric = 3;

  -- Everyone sees every personal goal: their own first, then roster order.
  page := pg_temp.page(3, '2027-01-05 13:00-06');
  assert jsonb_path_query_array(page, '$.personal_goals[*].name') = '["Three", "Owner", "Two"]',
    jsonb_path_query_array(page, '$.personal_goals[*].name')::text;
  assert jsonb_path_query_array(page, '$.personal_goals[*].can_participate') = '[true, false, false]';
  assert jsonb_path_query_array(page, '$.personal_goals[*].can_manage') = '[true, false, false]';
  assert page -> 'personal_goals' -> 2 -> 'definition' = 'null'::jsonb;
  assert (page -> 'personal_goals' -> 2 -> 'me' ->> 'actual')::numeric = 40, 'the creator''s progress';
  assert jsonb_path_query_array(page, '$.goals[*].name') = '["Shared"]';

  perform test.sign_in(test.id(3));
  history := private.get_goal_history_at(
    test.id(701), null, null, test.id(3), '2027-01-05 13:00-06');
  assert not (history -> 'member' ->> 'is_you')::boolean, 'always the creator''s records';
  assert jsonb_array_length(history -> 'records') = 1;
  assert not (history -> 'records' -> 0 ->> 'can_correct')::boolean;
  assert history -> 'group_periods' = '[]'::jsonb and history -> 'collective_periods' = '[]'::jsonb;

  -- Nobody else controls it, the group owner included.
  foreach actor in array array[1, 3, 9] loop
    perform test.fails(format(
      $q$select test.record_at(701, %s, '2027-01-05 14:00-06', 'add', 1)$q$, actor), '42501');
    perform test.sign_in(test.id(actor));
    perform test.fails(
      $q$select private.save_goal_at(test.id(701), test.id(10), 1, '{"name":"Taken"}', '2027-01-05 14:00-06')$q$,
      '42501');
    perform test.fails(
      $q$select private.archive_goal_at(test.id(701), 1, '2027-01-05 14:00-06')$q$, '42501');
    perform test.fails(format(
      $q$select private.void_goal_activity_at(%L, '2027-01-05 14:00-06')$q$, record_id), '42501');
  end loop;
  perform test.sign_in(test.id(1));
  perform test.fails(
    $q$select private.arrange_goals_at(test.id(10), 2, array[test.id(710), test.id(701)], null, '2027-01-05 14:00-06')$q$,
    '22023', 'goal_set_mismatch');
  perform test.fails(
    $q$select private.arrange_goals_at(test.id(10), 2, array[test.id(710)], test.id(701), '2027-01-05 14:00-06')$q$,
    '22023', 'invalid_featured');

  perform test.sign_in(test.id(9));
  perform test.fails($q$select private.get_group_page_at(test.id(10), '2027-01-05 14:00-06')$q$, '42501');
  perform test.fails(
    $q$select private.get_goal_history_at(test.id(701), null, null, null, '2027-01-05 14:00-06')$q$, '42501');
end;
$$;

-- Revoking the permission blocks new personal goals only.
select test.sign_in(test.id(1));
select private.update_group_settings_at(
  test.id(10), 2, '{"personal_goals_allowed":false}', '2027-01-05 15:00-06');
select test.fails(
  $q$select test.goal_at(705, 10, 2, '2027-01-05 15:05-06', pg_temp.personal('Late'))$q$,
  'PT409', 'personal_goals_disabled');
select test.record_at(701, 2, '2027-01-05 15:10-06', 'add', 2);
select test.sign_in(test.id(2));
select private.save_goal_at(
  test.id(701), test.id(10), 1, '{"name":"Two, renamed"}', '2027-01-05 15:15-06');
select test.sign_in(test.id(3));
select private.archive_goal_at(test.id(702), 1, '2027-01-05 15:20-06');

-- A departed member's goals are hidden, refused and kept, and return with them.
select test.leave_at(test.id(10), 2, '2027-01-06 09:00-06');

do $$
declare
  page jsonb := pg_temp.page(3, '2027-01-06 10:00-06');
begin
  assert not jsonb_path_exists(page, '$.personal_goals[*] ? (@.name == "Two, renamed")');
  perform test.fails(
    $q$select private.get_goal_history_at(test.id(701), null, null, null, '2027-01-06 10:00-06')$q$, '42501');
  -- Shared history offers current members only.
  perform test.fails(
    $q$select private.get_goal_history_at(test.id(710), null, null, test.id(2), '2027-01-06 10:00-06')$q$,
    '22023', 'invalid_member');
  perform test.sign_in(test.id(2));
  perform test.fails($q$select private.get_group_page_at(test.id(10), '2027-01-06 10:00-06')$q$, '42501');
  perform test.fails(
    $q$select private.get_goal_history_at(test.id(701), null, null, null, '2027-01-06 10:00-06')$q$, '42501');
  perform test.fails($q$select test.record_at(701, 2, '2027-01-06 10:00-06', 'add', 1)$q$, '42501');
  perform test.fails(
    $q$select private.save_goal_at(test.id(701), test.id(10), 2, '{"name":"Gone"}', '2027-01-06 10:00-06')$q$,
    '42501');
  perform test.fails($q$select private.archive_goal_at(test.id(701), 2, '2027-01-06 10:00-06')$q$, '42501');
  assert exists (select 1 from public.goals where id = test.id(701));
end;
$$;

select test.join_at(test.id(10), 2, '2027-01-07 09:00-06');

do $$
begin
  assert jsonb_path_exists(pg_temp.page(3, '2027-01-07 10:00-06'),
    '$.personal_goals[*] ? (@.name == "Two, renamed")');
  assert (select count(*) = 2 from public.goal_activity where goal_id = test.id(701));
end;
$$;

rollback;
