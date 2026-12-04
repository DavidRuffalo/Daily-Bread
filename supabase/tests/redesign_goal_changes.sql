-- Goal edits, per-timeline target versions, personalized targets, corrections
-- and retries (TD-01 sections 6.4 and 7; TD-02 sections 10 and 14.2).
-- 2027-01-04 is a Monday; Chicago is UTC-6. Owner 1, members 2 and 3.
begin;
select test.users(1, 2, 3);
select test.group_at(10, 1, '2027-01-04 09:00-06');
select test.join_at(test.id(10), m, '2027-01-04 09:30-06') from unnest(array[2, 3]) m;
select test.goal_at(901, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Miles","method":"add","unit":"miles","participation":"both","rhythm":"weekly","target":10,"collective_rhythm":"every_30_days","collective_target":100}');
select test.goal_at(902, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Pages","method":"add","unit":"pages","participation":"both","rhythm":"daily","target":3,"collective_rhythm":"one_time","collective_target":100}');
select test.goal_at(907, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Own pace","method":"add","unit":"reps","rhythm":"weekly","target":10,"personalized":true}');
select test.record_at(901, 2, '2027-01-05 12:00-06', 'add', 1);
select test.record_at(902, 2, '2027-01-05 12:00-06', 'add', 1);

create function pg_temp.edit(goal integer, revision integer, patch jsonb, at_time timestamptz)
returns jsonb
language plpgsql
as $$
begin
  perform test.sign_in(test.id(1));
  return private.save_goal_at(test.id(goal), test.id(10), revision, patch, at_time);
end;
$$;

create function pg_temp.versions(goal integer) returns bigint
language sql
as $$ select count(*) from public.goal_target_versions where goal_id = test.id(goal) $$;

-- Each timeline changes at its own boundary.
do $$
declare
  view jsonb;
begin
  view := pg_temp.edit(901, 1, '{"target":20}', '2027-01-13 10:00-06');
  assert (view -> 'me' ->> 'target')::numeric = 10, 'this week is unchanged';
  assert view -> 'definition' -> 'pending_targets' -> 0 ->> 'timeline' = 'individual';
  assert (view -> 'definition' -> 'pending_targets' -> 0 ->> 'effective_from')::timestamptz
    = '2027-01-18 00:00-06';
  view := pg_temp.edit(901, 2, '{"collective_target":500}', '2027-01-14 10:00-06');
  assert (view -> 'me' ->> 'target')::numeric = 10 and (view -> 'collective' ->> 'target')::numeric = 100;
  assert (view -> 'definition' -> 'pending_targets' -> 0 ->> 'effective_from')::timestamptz
    = '2027-02-03 00:00-06';
  assert jsonb_array_length(view -> 'definition' -> 'pending_targets') = 2;
  assert (view -> 'definition' ->> 'target')::numeric = 20, 'the editor shows what was saved';

  -- Saving again replaces a pending version; reverting removes it.
  perform pg_temp.edit(901, 3, '{"target":25}', '2027-01-14 11:00-06');
  assert pg_temp.versions(901) = 4;
  view := pg_temp.edit(901, 4, '{"target":10}', '2027-01-14 12:00-06');
  assert pg_temp.versions(901) = 3;
  assert jsonb_array_length(view -> 'definition' -> 'pending_targets') = 1;
  perform pg_temp.edit(901, 5, '{"target":20}', '2027-01-14 13:00-06');
  assert (test.goal_view(901, 2, '2027-01-17 23:59-06') -> 'me' ->> 'target')::numeric = 10;
  view := test.goal_view(901, 2, '2027-01-18 00:00-06');
  assert (view -> 'me' ->> 'target')::numeric = 20 and (view -> 'collective' ->> 'target')::numeric = 100;
  assert (test.goal_view(901, 2, '2027-02-03 00:00-06') -> 'collective' ->> 'target')::numeric = 500;

  -- A one-time collective target changes now; the daily one tomorrow.
  view := pg_temp.edit(902, 1, '{"target":8,"collective_target":50}', '2027-01-13 10:00-06');
  assert (view -> 'me' ->> 'target')::numeric = 3 and (view -> 'collective' ->> 'target')::numeric = 50;
  assert (test.goal_view(902, 2, '2027-01-14 00:00-06') -> 'me' ->> 'target')::numeric = 8;
  perform test.fails(
    $q$select pg_temp.edit(902, 2, '{"unit":"words"}', '2027-01-13 11:00-06')$q$,
    'PT409', 'goal_definition_locked');
end;
$$;

-- Drafts are edited in place until something depends on them.
select test.goal_at(903, 10, 1, '2027-01-13 10:00-06',
  '{"name":"Draft","method":"add","unit":"km","rhythm":"weekly","target":5}');
select test.goal_at(904, 10, 1, '2027-01-13 10:00-06',
  '{"name":"Untouched","method":"add","unit":"km","rhythm":"weekly","target":5}');
select test.goal_at(905, 10, 1, '2027-01-13 10:00-06',
  '{"name":"Source","method":"add","unit":"km","rhythm":"weekly","target":5}');

do $$
declare
  view jsonb;
begin
  view := pg_temp.edit(903, 1, '{"method":"complete","target":2}', '2027-01-13 11:00-06');
  assert view -> 'definition' ->> 'method' = 'complete' and view -> 'definition' ->> 'unit' is null;
  assert (view -> 'me' ->> 'target')::numeric = 2 and pg_temp.versions(903) = 1;
  assert (view -> 'definition' ->> 'draft')::boolean;
  -- Creating again with the original definition is still a successful retry.
  perform test.goal_at(903, 10, 1, '2027-01-13 11:30-06',
    '{"name":"Draft","method":"add","unit":"km","rhythm":"weekly","target":5}');
  perform test.record_at(903, 2, '2027-01-13 12:00-06', 'complete');
  perform test.fails(
    $q$select pg_temp.edit(903, 2, '{"rhythm":"daily"}', '2027-01-13 13:00-06')$q$,
    'PT409', 'goal_definition_locked');
  -- A closed period locks an untouched goal too.
  perform test.fails(
    $q$select pg_temp.edit(904, 1, '{"unit":"mi"}', '2027-01-18 09:00-06')$q$,
    'PT409', 'goal_definition_locked');
  perform pg_temp.edit(904, 1, '{"name":"Renamed"}', '2027-01-18 09:00-06');
  perform test.goal_at(906, 10, 1, '2027-01-13 10:30-06',
    '{"name":"Sprint","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000905","collective_target":50}');
  perform test.fails(
    $q$select pg_temp.edit(905, 1, '{"unit":"mi"}', '2027-01-13 11:00-06')$q$,
    'PT409', 'goal_definition_locked');
  perform pg_temp.edit(905, 1, '{"target":9}', '2027-01-13 11:00-06');
  assert (test.goal_view(906, 1, '2027-01-19 12:00-06') -> 'collective' ->> 'target')::numeric = 50;
end;
$$;

-- Personalized targets: the first applies now, later ones next period.
do $$
declare
  view jsonb;
begin
  perform test.sign_in(test.id(2));
  view := private.set_my_goal_target_at(test.id(907), 4, '2027-01-13 10:00-06');
  assert (view -> 'me' ->> 'target')::numeric = 4;
  view := private.set_my_goal_target_at(test.id(907), 6, '2027-01-13 11:00-06');
  assert (view -> 'me' ->> 'target')::numeric = 4;
  assert (view -> 'me' -> 'pending_target' ->> 'target')::numeric = 6, view::text;
  perform private.set_my_goal_target_at(test.id(907), 6, '2027-01-13 11:05-06');
  view := private.set_my_goal_target_at(test.id(907), 4, '2027-01-13 12:00-06');
  assert view -> 'me' -> 'pending_target' = 'null'::jsonb, view::text;
  assert (select count(*) = 1 from public.goal_member_targets where goal_id = test.id(907));
  perform private.set_my_goal_target_at(test.id(907), 7, '2027-01-13 13:00-06');
  assert (test.goal_view(907, 2, '2027-01-18 00:00-06') -> 'me' ->> 'target')::numeric = 7;
  assert (test.goal_view(907, 3, '2027-01-18 00:00-06') -> 'me' ->> 'target')::numeric = 10;
  perform test.sign_in(test.id(2));
  perform test.fails($q$select private.set_my_goal_target_at(test.id(907), 0, '2027-01-13 14:00-06')$q$,
    '22023', 'target_out_of_bounds');
  perform test.fails($q$select private.set_my_goal_target_at(test.id(901), 5, '2027-01-13 14:00-06')$q$,
    'PT409', 'not_personalized');
end;
$$;

select test.goal_at(908, 10, 1, '2027-01-13 10:00-06',
  '{"name":"Savings","method":"update","unit":"$","rhythm":"one_time","target":500,"direction":"increase","personalized":true}');

do $$
begin
  perform test.sign_in(test.id(2));
  perform private.set_my_goal_target_at(test.id(908), 300, '2027-01-13 11:00-06');
  perform test.record_at(908, 2, '2027-01-13 12:00-06', 'update', 200);
  -- Lowering a personal one-time target to a value already reached attains it.
  perform test.sign_in(test.id(2));
  perform private.set_my_goal_target_at(test.id(908), 150, '2027-01-13 13:00-06');
  assert exists (select 1 from public.goal_member_achievements
    where goal_id = test.id(908) and user_id = test.id(2));
  perform test.fails($q$select private.set_my_goal_target_at(test.id(908), 900, '2027-01-14 13:00-06')$q$,
    'PT409', 'target_locked');
end;
$$;

-- Corrections work only while every window containing the record is still open.
select test.goal_at(910, 10, 1, '2027-02-08 08:00-06',
  '{"name":"Daily","method":"complete","rhythm":"daily"}');
select test.goal_at(911, 10, 1, '2027-02-08 08:00-06',
  '{"name":"Weekly","method":"add","unit":"km","rhythm":"weekly","target":5}');
select test.goal_at(912, 10, 1, '2027-02-08 08:05-06',
  '{"name":"Dash","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000911","collective_target":8}');
select test.goal_at(913, 10, 1, '2027-02-08 08:00-06',
  '{"name":"Once","method":"add","unit":"km","rhythm":"one_time","target":5}');

do $$
declare
  record_id uuid;
  result jsonb;
begin
  result := test.record_at(910, 2, '2027-02-09 12:00-06', 'complete');
  record_id := (result -> 'activity' ->> 'id')::uuid;
  perform test.sign_in(test.id(2));
  perform private.void_goal_activity_at(record_id, '2027-02-09 13:00-06');
  perform private.void_goal_activity_at(record_id, '2027-02-11 13:00-06');
  assert exists (select 1 from public.check_in_credits
    where group_id = test.id(10) and user_id = test.id(2) and period_date = '2027-02-09'),
    'taking part is not undone';
  -- A voided completion can be recorded again.
  result := test.record_at(910, 2, '2027-02-09 14:00-06', 'complete');
  perform test.sign_in(test.id(2));
  perform test.fails(format($q$select private.void_goal_activity_at(%L, '2027-02-10 00:00-06')$q$,
    result -> 'activity' ->> 'id'), 'PT409', 'correction_window_closed');

  result := test.record_at(911, 2, '2027-02-09 12:00-06', 'add', 3);
  record_id := (result -> 'activity' ->> 'id')::uuid;
  perform test.record_at(911, 3, '2027-02-09 13:00-06', 'add', 5);
  -- The week is open, but the sprint holding the record has been achieved.
  perform test.sign_in(test.id(2));
  perform test.fails(format($q$select private.void_goal_activity_at(%L, '2027-02-09 14:00-06')$q$,
    record_id), 'PT409', 'correction_window_closed');
  result := test.record_at(911, 2, '2027-02-09 15:00-06', 'add', 1);
  perform test.sign_in(test.id(2));
  perform private.void_goal_activity_at(
    (result -> 'activity' ->> 'id')::uuid, '2027-02-09 16:00-06');

  result := test.record_at(913, 2, '2027-02-09 12:00-06', 'add', 2);
  perform test.sign_in(test.id(2));
  perform private.void_goal_activity_at(
    (result -> 'activity' ->> 'id')::uuid, '2027-03-09 12:00-06');
  result := test.record_at(913, 2, '2027-02-09 13:00-06', 'add', 6);
  perform test.sign_in(test.id(2));
  perform test.fails(format($q$select private.void_goal_activity_at(%L, '2027-02-09 14:00-06')$q$,
    result -> 'activity' ->> 'id'), 'PT409', 'correction_window_closed');
end;
$$;

-- Retries (TD-01 section 6.4).
select test.goal_at(920, 10, 1, '2027-03-01 08:00-06',
  '{"name":"Late","method":"add","unit":"km","rhythm":"daily","target":5,"response_mode":"optional","response_prompt":"Where?"}');

create function pg_temp.record(actor integer, request integer, at_time timestamptz, amount numeric)
returns jsonb
language plpgsql
as $$
begin
  perform test.sign_in(test.id(actor));
  return private.record_goal_activity_at(
    test.id(920), test.id(request), '2027-03-02', 'add', amount, null, null, at_time);
end;
$$;

do $$
declare
  result jsonb;
begin
  perform pg_temp.record(2, 921, '2027-03-02 23:59:59-06', 4);
  result := pg_temp.record(2, 921, '2027-03-03 00:00:05-06', 4);
  assert (result -> 'activity' ->> 'amount')::numeric = 4;
  assert (select count(*) = 1 from public.goal_activity where goal_id = test.id(920));
  perform test.fails($q$select pg_temp.record(2, 922, '2027-03-03 00:00:05-06', 4)$q$,
    'PT409', 'date_changed');
  perform test.fails($q$select pg_temp.record(2, 921, '2027-03-02 23:59:59-06', 5)$q$,
    'PT409', 'request_reused');
  perform test.fails($q$select pg_temp.record(3, 921, '2027-03-02 23:59:59-06', 4)$q$,
    'PT409', 'request_reused');

  perform test.sign_in(test.id(2));
  perform test.fails(
    $q$select private.record_goal_activity_at(test.id(920), test.id(923), '2027-03-04', 'add', 1,
      'Park', 'Old question?', '2027-03-04 12:00-06')$q$,
    'PT409', 'prompt_changed');
  perform private.record_goal_activity_at(test.id(920), test.id(923), '2027-03-04', 'add', 1,
    ' Park ', 'Where?', '2027-03-04 12:00-06');
  perform pg_temp.edit(920, 1, '{"response_prompt":"Which route?"}', '2027-03-04 13:00-06');
  perform test.sign_in(test.id(2));
  -- Committed before the question changed: the retry succeeds and keeps the snapshot.
  result := private.record_goal_activity_at(test.id(920), test.id(923), '2027-03-04', 'add', 1,
    'Park', 'Where?', '2027-03-04 14:00-06');
  assert result -> 'activity' ->> 'response_prompt' = 'Where?', result::text;

  perform test.sign_in(test.id(1));
  perform private.archive_goal_at(test.id(920), 2, '2027-03-04 15:00-06');
  result := pg_temp.record(2, 921, '2027-03-05 12:00-06', 4);
  assert result -> 'goal' ->> 'archived_at' is not null;

  perform test.leave_at(test.id(10), 2, '2027-03-05 13:00-06');
  perform test.fails($q$select pg_temp.record(2, 921, '2027-03-05 14:00-06', 4)$q$, '42501');
end;
$$;

rollback;
