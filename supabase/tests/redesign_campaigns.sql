-- Collective targets, linked and independent campaigns, deadlines and
-- exactly-once celebration (TD-02 section 7). 2027-01-04 is a Monday.
begin;
select test.users(1, 2, 3);
select test.group_at(10, 1, '2027-01-04 09:00-06');
select test.join_at(test.id(10), m, '2027-01-04 09:30-06') from unnest(array[2, 3]) m;
select test.goal_at(401, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Running","method":"add","rhythm":"weekly","unit":"miles","target":10}');
-- Run before the sprint launches.
select test.record_at(401, 2, '2027-01-04 12:00-06', 'add', 7);
select test.goal_at(402, 10, 1, '2027-01-05 10:00-06',
  '{"name":"Fifty miles","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000401","collective_target":50}');

-- A linked sprint needs an active shared Complete or Add goal in this group.
select test.goal_at(403, 10, 1, '2027-01-05 10:05-06',
  '{"name":"Weight","method":"update","rhythm":"weekly","unit":"kg","target":70,"direction":"decrease"}');
select test.fails(format(
  $q$select test.goal_at(404, 10, 1, '2027-01-05 10:10-06',
    '{"name":"Bad","kind":"linked_campaign","source_goal_id":"%s","collective_target":5}')$q$, source),
  '22023', 'invalid_source')
from unnest(array[test.id(402), test.id(403), test.id(999)]) source;

do $$
declare
  result jsonb;
  view jsonb;
  feed jsonb;
begin
  -- Scenario 11: one record, both eligible targets, no pre-launch activity.
  result := test.record_at(401, 2, '2027-01-05 12:00-06', 'add', 5);
  assert (result -> 'goal' -> 'me' ->> 'actual')::numeric = 12;
  view := test.goal_view(402, 2, '2027-01-05 13:00-06');
  assert (view -> 'collective' ->> 'total')::numeric = 5 and view -> 'collective' ->> 'state' = 'open';
  assert view ->> 'unit' = 'miles' and view -> 'source' ->> 'name' = 'Running';
  assert view -> 'me' = 'null'::jsonb and not (view ->> 'can_participate')::boolean;
  assert (select count(*) = 2 from public.goal_activity where goal_id = test.id(401));
  perform test.fails($q$select test.record_at(402, 2, '2027-01-05 12:00-06', 'add', 5)$q$,
    'PT409', 'log_on_source_goal');

  result := test.record_at(401, 1, '2027-01-06 12:00-06', 'add', 30);
  assert result -> 'achieved_goal_ids' = '[]'::jsonb;
  result := test.record_at(401, 3, '2027-01-06 13:00-06', 'add', 17);
  assert result -> 'achieved_goal_ids' = jsonb_build_array(test.id(402));
  assert (select achieved_at = '2027-01-06 13:00-06' from public.goals where id = test.id(402));
  -- Excess is kept; the finished window takes nothing more; no second post.
  perform test.record_at(401, 3, '2027-01-07 12:00-06', 'add', 8);
  view := test.goal_view(402, 2, '2027-01-07 13:00-06');
  assert (view -> 'collective' ->> 'total')::numeric = 52, view -> 'collective' ->> 'total';
  assert view -> 'collective' ->> 'state' = 'achieved';
  -- The sprint's breakdown is optional and not preselected.
  assert view -> 'widgets' = '{}'::jsonb;
  assert (select count(*) = 1 from public.community_posts where kind = 'celebration');
  perform test.sign_in(test.id(2));
  feed := public.get_community_feed(test.id(10));
  assert feed -> 'items' -> 0 ->> 'type' = 'celebration';
  assert feed -> 'items' -> 0 -> 'celebration' ->> 'name' = 'Fifty miles';
  assert (feed -> 'items' -> 0 -> 'celebration' ->> 'total')::numeric = 52;
  assert (feed -> 'items' -> 0 -> 'celebration' ->> 'target')::numeric = 50;
  assert feed -> 'items' -> 0 ->> 'author_name' is null;
  -- Recurring targets never celebrate.
  assert not exists (select 1 from public.community_posts where goal_id = test.id(401));
end;
$$;

-- Scenario 5: daily completion plus a collective total by a deadline.
select test.goal_at(405, 10, 1, '2027-01-08 08:00-06',
  '{"name":"Reading","method":"complete","rhythm":"daily","participation":"both","collective_rhythm":"one_time","collective_target":4,"deadline_date":"2027-01-12"}');
-- Scenario 10: a collective-only total with no individual quota.
select test.goal_at(406, 10, 1, '2027-01-08 08:00-06',
  '{"name":"Litter","method":"add","unit":"bags","participation":"collective","collective_rhythm":"one_time","collective_target":10}');
-- A target the group misses.
select test.goal_at(407, 10, 1, '2027-01-08 08:00-06',
  '{"name":"Chairs","method":"add","unit":"chairs","participation":"collective","collective_rhythm":"one_time","collective_target":100,"deadline_date":"2027-01-08"}');
-- Scenario 12: an independent challenge with an optional response.
select test.goal_at(408, 10, 1, '2027-01-08 08:00-06',
  '{"name":"Birds","kind":"independent_campaign","method":"add","unit":"sightings","collective_target":3,"response_mode":"optional","response_prompt":"What did you see?"}');
-- Scenario 26: one completion per member.
select test.goal_at(409, 10, 1, '2027-01-08 08:00-06',
  '{"name":"Visit","kind":"independent_campaign","method":"complete","collective_target":3}');

do $$
declare
  result jsonb;
  view jsonb;
  member integer;
begin
  foreach member in array array[1, 2, 3] loop
    perform test.record_at(405, member, '2027-01-08 12:00-06', 'complete');
  end loop;
  perform test.fails($q$select test.record_at(405, 1, '2027-01-08 13:00-06', 'complete')$q$,
    'PT409', 'already_completed');
  result := test.record_at(405, 1, '2027-01-09 12:00-06', 'complete');
  assert result -> 'achieved_goal_ids' = jsonb_build_array(test.id(405));
  -- The daily expectation continues after the shared milestone closes.
  result := test.record_at(405, 2, '2027-01-10 12:00-06', 'complete');
  assert (result -> 'goal' -> 'me' ->> 'met')::boolean;
  assert (result -> 'goal' -> 'collective' ->> 'total')::numeric = 4;
  assert (select count(*) = 1 from public.community_posts where goal_id = test.id(405));

  result := test.record_at(406, 2, '2027-01-08 12:00-06', 'add', 6);
  view := result -> 'goal';
  assert view -> 'me' ->> 'target' is null and (view -> 'collective' ->> 'my_contribution')::numeric = 6;
  result := test.record_at(406, 3, '2027-01-08 13:00-06', 'add', 4);
  assert result -> 'achieved_goal_ids' = jsonb_build_array(test.id(406));
  perform test.fails($q$select test.record_at(406, 1, '2027-01-08 14:00-06', 'add', 1)$q$,
    'PT409', 'goal_closed');

  -- The deadline day counts until the next local midnight.
  perform test.record_at(407, 2, '2027-01-08 23:59:59-06', 'add', 5);
  perform test.fails($q$select test.record_at(407, 2, '2027-01-09 00:00-06', 'add', 5)$q$,
    'PT409', 'goal_closed');
  view := test.goal_view(407, 1, '2027-01-09 09:00-06');
  assert view -> 'collective' ->> 'state' = 'closed' and (view -> 'collective' ->> 'total')::numeric = 5;
  assert not exists (select 1 from public.community_posts where goal_id = test.id(407));

  result := test.record_at(408, 2, '2027-01-08 12:00-06', 'add', 2, 'A heron');
  assert result -> 'activity' ->> 'response' = 'A heron';
  assert (test.goal_view(401, 2, '2027-01-08 13:00-06') -> 'me' ->> 'actual')::numeric = 12,
    'sightings add no miles';
  assert (select count(*) = 0 from public.community_posts where goal_id = test.id(408));

  perform test.record_at(409, 1, '2027-01-08 12:00-06', 'complete');
  perform test.fails($q$select test.record_at(409, 1, '2027-01-11 12:00-06', 'complete')$q$,
    'PT409', 'already_completed');
  perform test.record_at(409, 2, '2027-01-11 12:00-06', 'complete');
  result := test.record_at(409, 3, '2027-01-12 12:00-06', 'complete');
  assert result -> 'achieved_goal_ids' = jsonb_build_array(test.id(409));
end;
$$;

-- Section 6.2: each member's single completion, counted in its collective week,
-- and a one-time pair that closes together.
select test.goal_at(410, 10, 1, '2027-01-13 08:00-06',
  '{"name":"Once, weekly","method":"complete","rhythm":"one_time","participation":"both","collective_rhythm":"weekly","collective_target":2}');
select test.goal_at(411, 10, 1, '2027-01-13 08:00-06',
  '{"name":"Once, once","method":"complete","rhythm":"one_time","participation":"both","collective_rhythm":"one_time","collective_target":2,"deadline_date":"2027-01-20"}');
-- Lowering a one-time target can reach it at once.
select test.goal_at(412, 10, 1, '2027-01-13 08:00-06',
  '{"name":"Cans","method":"add","unit":"cans","participation":"collective","collective_rhythm":"one_time","collective_target":100}');

do $$
declare
  view jsonb;
begin
  perform test.record_at(410, 1, '2027-01-13 12:00-06', 'complete');
  perform test.record_at(410, 2, '2027-01-19 12:00-06', 'complete');
  view := test.goal_view(410, 1, '2027-01-19 13:00-06');
  assert (view -> 'collective' ->> 'total')::numeric = 1, 'each completion counts in its own week';
  perform test.record_at(411, 1, '2027-01-13 12:00-06', 'complete');
  perform test.record_at(411, 2, '2027-01-14 12:00-06', 'complete');
  perform test.fails($q$select test.record_at(411, 1, '2027-01-15 12:00-06', 'complete')$q$,
    'PT409', 'already_completed');
  assert (select achieved_at is not null from public.goals where id = test.id(411));

  perform test.record_at(412, 2, '2027-01-13 12:00-06', 'add', 20);
  perform test.sign_in(test.id(1));
  view := private.save_goal_at(test.id(412), test.id(10), 1, '{"collective_target":20}', '2027-01-14 12:00-06');
  assert view -> 'collective' ->> 'state' = 'achieved';
  assert (select count(*) = 1 from public.community_posts where goal_id = test.id(412));
  perform test.fails(
    $q$select private.save_goal_at(test.id(412), test.id(10), 2, '{"collective_target":500}', '2027-01-15 12:00-06')$q$,
    'PT409', 'target_locked');
  -- A retry of the lowering is still a success.
  perform private.save_goal_at(test.id(412), test.id(10), 1, '{"collective_target":20}', '2027-01-15 12:00-06');
  assert (select count(*) = 1 from public.community_posts where goal_id = test.id(412));
  -- A deadline passed: the target is locked.
  perform test.fails(
    $q$select private.save_goal_at(test.id(407), test.id(10), 1, '{"collective_target":1}', '2027-01-15 12:00-06')$q$,
    'PT409', 'target_locked');
end;
$$;

-- Archiving: a running sprint protects its source; ending it never celebrates.
select test.goal_at(413, 10, 1, '2027-01-18 08:00-06',
  '{"name":"Steps","method":"add","rhythm":"daily","unit":"steps","target":10}');
select test.goal_at(414, 10, 1, '2027-01-18 08:05-06',
  '{"name":"Sprint","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000413","collective_target":1000}');

do $$
begin
  perform test.sign_in(test.id(1));
  perform test.fails($q$select private.archive_goal_at(test.id(413), 1, '2027-01-18 12:00-06')$q$,
    'PT409', 'goal_has_active_sprint');
  perform private.archive_goal_at(test.id(414), 1, '2027-01-18 12:00-06');
  perform private.archive_goal_at(test.id(413), 1, '2027-01-18 12:05-06');
  assert not exists (select 1 from public.community_posts where goal_id = test.id(414));
  perform test.fails($q$select test.record_at(413, 1, '2027-01-18 13:00-06', 'add', 5)$q$,
    'PT409', 'goal_closed');
end;
$$;

-- Deleting a group still removes campaigns together with their sources.
delete from public.groups where id = test.id(10);
do $$ begin assert not exists (select 1 from public.goals); end; $$;

rollback;
