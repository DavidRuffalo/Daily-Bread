-- Closed goal periods and longest streaks never change through any permitted
-- mutation (TD-02 section 8.4). "Now" for the mutations is Wednesday the 20th.
begin;
select test.users(1, 2, 3, 4);
select test.group_at(10, 1, '2027-01-04 09:00-06', '{"personal_goals_allowed":true}');
select test.join_at(test.id(10), m, '2027-01-04 09:30-06') from unnest(array[2, 3]) m;
select test.goal_at(951, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Daily","method":"add","unit":"km","rhythm":"daily","target":5,"group_threshold":50,"widgets":["goal_streak_personal","goal_streak_group"]}');
select test.goal_at(952, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Weekly together","method":"add","unit":"km","participation":"collective","collective_rhythm":"weekly","collective_target":8}');
select test.goal_at(953, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Own pace","method":"add","unit":"km","rhythm":"weekly","target":4,"personalized":true}');

select test.record_at(g, m, (d.day::date + time '12:00') at time zone 'America/Chicago', 'add', 6)
from generate_series(date '2027-01-05', date '2027-01-19', interval '1 day') d(day)
cross join unnest(array[951, 952, 953]) g
cross join unnest(array[1, 2, 3]) m
where extract(day from d.day)::integer % (m + 1) <> 0
order by d.day, g, m;

create function pg_temp.closed_history() returns jsonb
language sql
as $$
  with ends as (select timestamptz '2027-03-01 12:00-06' as later)
  select jsonb_build_object(
    'personal', (select jsonb_agg(jsonb_build_array(g.id, m, o.period_date, o.outcome)
        order by g.id, m, o.period_date)
      from public.goals g cross join unnest(array[1, 2, 3]) m
      cross join lateral private.personal_goal_outcomes(g, test.id(m), 'America/Chicago', ends.later) o
      join lateral private.goal_periods(g, 'individual', 'America/Chicago', ends.later) p
        on p.period_date = o.period_date and p.closes_at <= '2027-01-20 00:00-06'
      where g.id in (test.id(951), test.id(953))),
    'group', (select jsonb_agg(jsonb_build_array(g.id, to_jsonb(o)) order by g.id, o.period_date)
      from public.goals g
      cross join lateral private.group_goal_outcomes(g, 'America/Chicago', ends.later) o
      where g.id in (test.id(951), test.id(953)) and o.period_date < '2027-01-18'
        or g.id = test.id(951) and o.period_date < '2027-01-20'
        or g.id = test.id(952) and o.period_date < '2027-01-18'),
    'totals', (select jsonb_agg(jsonb_build_array(a.goal_id, a.local_date, a.user_id, a.amount)
        order by a.goal_id, a.local_date, a.user_id)
      from public.goal_activity a
      where a.local_date < '2027-01-18' and a.voided_at is null))
  from ends
$$;

create temp table snapshot as select pg_temp.closed_history() as history;

do $$
declare
  old_record uuid;
begin
  assert (select jsonb_array_length(history -> 'group') > 10
    and jsonb_path_exists(history, '$.group[*][1] ? (@.outcome == "fail")')
    and jsonb_path_exists(history, '$.group[*][1] ? (@.outcome == "success")') from snapshot),
    (select history::text from snapshot);

  -- New and corrected activity.
  perform test.record_at(951, 2, '2027-01-20 08:00-06', 'add', 30);
  select a.id into strict old_record from public.goal_activity a
  where a.goal_id = test.id(951) and a.user_id = test.id(1) and a.local_date = '2027-01-05';
  perform test.sign_in(test.id(1));
  perform test.fails(format($q$select private.void_goal_activity_at(%L, '2027-01-20 08:00-06')$q$,
    old_record), 'PT409', 'correction_window_closed');
  assert pg_temp.closed_history() = (select history from snapshot), 'after activity';

  -- Targets, thresholds, personalized targets and presentation.
  perform private.save_goal_at(test.id(951), test.id(10), 1,
    '{"name":"Renamed","target":50,"group_threshold":100,"response_mode":"optional","widgets":[]}',
    '2027-01-20 09:00-06');
  perform private.save_goal_at(test.id(952), test.id(10), 1, '{"collective_target":900}', '2027-01-20 09:00-06');
  perform private.set_my_goal_target_at(test.id(953), 100, '2027-01-20 09:05-06');
  perform private.set_my_goal_target_at(test.id(953), 200, '2027-01-20 09:10-06');
  perform private.arrange_goals_at(test.id(10), 1,
    array[test.id(953), test.id(952), test.id(951)], test.id(952), '2027-01-20 09:15-06');
  perform private.update_group_settings_at(
    test.id(10), 2, '{"personal_goals_allowed":false}', '2027-01-20 09:20-06');
  assert pg_temp.closed_history() = (select history from snapshot), 'after targets';

  -- Membership and names.
  perform test.join_at(test.id(10), 4, '2027-01-20 10:00-06');
  perform test.leave_at(test.id(10), 3, '2027-01-20 10:05-06');
  perform test.join_at(test.id(10), 3, '2027-01-20 10:10-06');
  update public.profiles set display_name = 'New name' where id = test.id(1);
  assert pg_temp.closed_history() = (select history from snapshot), 'after membership';

  -- Campaigns and archiving.
  perform test.goal_at(954, 10, 1, '2027-01-20 11:00-06',
    '{"name":"Sprint","kind":"linked_campaign","source_goal_id":"ee000000-0000-4000-8000-000000000951","collective_target":5}');
  perform test.record_at(951, 1, '2027-01-20 12:00-06', 'add', 6);
  perform test.sign_in(test.id(1));
  perform private.archive_goal_at(test.id(951), 2, '2027-01-20 13:00-06');
  perform private.archive_goal_at(test.id(952), 2, '2027-01-20 13:00-06');
  perform private.archive_goal_at(test.id(953), 1, '2027-01-20 13:00-06');
  assert pg_temp.closed_history() = (select history from snapshot),
    'closed history changed: ' || pg_temp.closed_history()::text;
end;
$$;

-- A finished one-time window keeps the population it ended with: joins and
-- departures afterwards change neither its counts nor its attainment.
select test.users(5, 6, 7, 8);
select test.group_at(20, 5, '2027-04-05 09:00-05');
select test.join_at(test.id(20), m, '2027-04-05 09:30-05') from unnest(array[6, 7]) m;
select test.goal_at(960, 20, 5, '2027-04-05 10:00-05',
  '{"name":"By Wednesday","method":"add","unit":"km","rhythm":"one_time","target":10,"deadline_date":"2027-04-07","widgets":["combined_attainment","members_meeting_targets"]}');
select test.goal_at(961, 20, 5, '2027-04-05 10:00-05',
  '{"name":"Archived","method":"add","unit":"km","rhythm":"one_time","target":10,"widgets":["combined_attainment","members_meeting_targets"]}');
select test.record_at(g, m, '2027-04-06 12:00-05', 'add', amount)
from unnest(array[960, 961]) g cross join (values (5, 4), (6, 12)) v(m, amount);
select test.sign_in(test.id(5));
select private.archive_goal_at(test.id(961), 1, '2027-04-07 12:00-05');

create function pg_temp.result(goal integer, at_time timestamptz) returns jsonb
language plpgsql
as $$
declare
  grp public.groups;
  g public.goals;
begin
  select * into strict g from public.goals where id = test.id(goal);
  select * into strict grp from public.groups where id = g.group_id;
  return jsonb_build_object(
    'combined', private.goal_widget_view(g, grp.time_zone, test.id(5), test.id(5), 'combined_attainment', at_time),
    'members', private.goal_widget_view(g, grp.time_zone, test.id(5), test.id(5), 'members_meeting_targets', at_time));
end;
$$;

do $$
declare
  deadline jsonb := pg_temp.result(960, '2027-04-08 09:00-05');
  archived jsonb := pg_temp.result(961, '2027-04-08 09:00-05');
  later jsonb;
  goal integer;
begin
  assert (deadline -> 'combined' ->> 'eligible')::integer = 3, deadline::text;
  assert (deadline -> 'combined' ->> 'numerator')::numeric = 14;
  assert (deadline -> 'combined' ->> 'denominator')::numeric = 30;
  assert (deadline -> 'members' ->> 'met')::integer = 1;
  assert deadline -> 'members' -> 'former' = 'null'::jsonb;

  -- The achiever leaves and someone new joins.
  perform test.leave_at(test.id(20), 6, '2027-04-09 09:00-05');
  perform test.join_at(test.id(20), 8, '2027-04-09 10:00-05');

  foreach goal in array array[960, 961] loop
    later := pg_temp.result(goal, '2027-04-10 09:00-05');
    assert later -> 'combined' = case goal when 960 then deadline else archived end -> 'combined',
      goal || ' ' || later::text;
    assert (later -> 'members' ->> 'eligible')::integer = 3, later::text;
    assert (later -> 'members' ->> 'met')::integer = 1;
    -- The departed member is counted without being named.
    assert later -> 'members' -> 'former' = '{"eligible": 1, "met": 1}', later::text;
    assert jsonb_path_query_array(later, '$.members.members[*].expected') = '[true, true, false]';
  end loop;
end;
$$;

-- While a one-time window is open, the expectation follows current members.
select test.goal_at(962, 20, 5, '2027-04-10 10:00-05',
  '{"name":"Open","method":"add","unit":"km","rhythm":"one_time","target":10,"widgets":["combined_attainment"]}');
do $$
begin
  assert (pg_temp.result(962, '2027-04-10 11:00-05') -> 'combined' ->> 'eligible')::integer = 3;
  perform test.leave_at(test.id(20), 7, '2027-04-10 12:00-05');
  assert (pg_temp.result(962, '2027-04-10 13:00-05') -> 'combined' ->> 'eligible')::integer = 2;
end;
$$;

rollback;
