-- History reads (TD-04 section 10): authorization, member ids, archived goals
-- described as they ended, and past check-in periods.
begin;
select test.users(1, 2, 3, 4, 5);
-- Members join on Monday 4 January 2027; goals start the following Monday.
select test.group_at(10, 1, '2027-01-04 08:00-06',
  '{"personal_goals_allowed":true,"time_zone":"America/Chicago"}');
select test.join_at(test.id(10), m, '2027-01-04 08:30-06') from unnest(array[2, 3]) m;
select test.goal_at(901, 10, 1, '2027-01-11 09:00-06',
  '{"name":"Weekly km","method":"add","unit":"km","rhythm":"weekly","target":10,"widgets":["combined_attainment","members_meeting_targets"]}');
select test.goal_at(902, 10, 2, '2027-01-11 09:00-06',
  '{"name":"Mine","scope":"personal","method":"complete","rhythm":"daily"}');
select test.goal_at(903, 10, 3, '2027-01-11 09:00-06',
  '{"name":"Theirs","scope":"personal","method":"complete","rhythm":"daily"}');
select test.record_at(901, 2, '2027-01-12 10:00-06', 'add', 12);
select test.record_at(901, 3, '2027-01-12 11:00-06', 'add', 4);

-- Member ids come from the history itself and open another member's records.
do $$
declare
  history jsonb;
  other jsonb;
  item jsonb;
begin
  perform test.sign_in(test.id(1));
  history := private.get_goal_history_at(test.id(901), null, null, null, '2027-01-13 10:00-06');
  assert history -> 'goal' ->> 'id' = test.id(901)::text;
  assert (history -> 'goal' ->> 'can_participate')::boolean;
  assert jsonb_array_length(history -> 'members') = 3;
  assert history -> 'members' -> 0 ->> 'member_id' = test.id(1)::text
    and (history -> 'members' -> 0 ->> 'is_you')::boolean;
  other := private.get_goal_history_at(test.id(901), null, null,
    (history -> 'members' -> 1 ->> 'member_id')::uuid, '2027-01-13 10:00-06');
  assert not (other -> 'member' ->> 'is_you')::boolean;
  assert (other -> 'records' -> 0 ->> 'amount')::numeric = 12;
  assert not (other -> 'records' -> 0 ->> 'can_correct')::boolean, 'only the author corrects';

  -- A personal goal has one subject, and its creator is identified.
  history := private.get_goal_history_at(test.id(902), null, null, null, '2027-01-13 10:00-06');
  assert history -> 'members' = 'null'::jsonb;
  assert history -> 'goal' -> 'creator' ->> 'member_id' = test.id(2)::text;
  assert not (history -> 'goal' ->> 'can_participate')::boolean;
  assert not (history -> 'goal' ->> 'can_manage')::boolean;
  item := test.goal_view(902, 3, '2027-01-13 10:00-06');
  assert item -> 'creator' ->> 'member_id' = test.id(2)::text, 'the page identifies creators';
end;
$$;

-- A weekly goal archived on Wednesday keeps that week as it ended, whatever
-- happens to targets or membership before the week would have closed.
select test.sign_in(test.id(1));
select private.save_goal_at(test.id(901), test.id(10), 1, '{"target":20}', '2027-01-13 11:00-06');
select private.archive_goal_at(test.id(901), 2, '2027-01-13 12:00-06');
select private.archive_goal_at(test.id(902), 1, '2027-01-13 12:30-06')
from (select test.sign_in(test.id(2))) s;
select private.archive_goal_at(test.id(903), 1, '2027-01-13 12:30-06')
from (select test.sign_in(test.id(3))) s;

create temp table ended (item jsonb);
do $$
begin
  perform test.sign_in(test.id(1));
  insert into ended select private.get_goal_history_at(
    test.id(901), null, null, null, '2027-01-13 13:00-06') -> 'goal';
  assert (select not (item ->> 'can_participate')::boolean from ended);
  assert (select item -> 'me' -> 'pending_target' = 'null'::jsonb from ended), 'nothing is scheduled';
  assert (select (item -> 'widgets' -> 'combined_attainment' ->> 'eligible')::integer = 3 from ended);
  assert (select (item -> 'widgets' -> 'combined_attainment' ->> 'total')::numeric = 16 from ended);
end;
$$;

select test.leave_at(test.id(10), 3, '2027-01-14 09:00-06');
select test.join_at(test.id(10), 4, '2027-01-14 10:00-06');

do $$
declare
  history jsonb;
  later jsonb;
begin
  perform test.sign_in(test.id(1));
  history := private.get_goal_history_at(test.id(901), null, null, null, '2027-03-01 12:00-06');
  later := history -> 'goal';
  assert (select later -> 'widgets' -> 'combined_attainment'
    = item -> 'widgets' -> 'combined_attainment' from ended), later::text;
  assert (later -> 'widgets' -> 'members_meeting_targets' ->> 'eligible')::integer = 3;
  assert (later -> 'widgets' -> 'members_meeting_targets' -> 'former' ->> 'eligible')::integer = 1,
    'a departed member is counted, not named';
  assert (select later -> 'me' -> 'actual' = item -> 'me' -> 'actual' from ended);

  -- A newcomer sees the group result without a result of their own.
  perform test.sign_in(test.id(4));
  history := private.get_goal_history_at(test.id(901), null, null, null, '2027-03-01 12:00-06');
  assert history -> 'goal' -> 'me' = 'null'::jsonb;

  -- Long after archiving, the default range still ends with the goal.
  perform test.sign_in(test.id(1));
  history := private.get_goal_history_at(test.id(901), null, null, test.id(2), '2029-06-01 12:00-05');
  assert history ->> 'to' = '2027-01-13', history ->> 'to';
  assert jsonb_array_length(history -> 'records') = 1;
  assert jsonb_array_length(history -> 'periods') = 1;
end;
$$;

-- Archived goals stay listed for members; a departed creator's goals do not.
do $$
declare
  listed jsonb;
begin
  perform test.sign_in(test.id(4));
  listed := private.list_archived_goals_for(test.id(10));
  assert (select array_agg(g ->> 'name' order by g ->> 'name') = array['Mine', 'Weekly km']
    from jsonb_array_elements(listed) g), listed::text;
  assert listed -> 0 -> 'creator' ->> 'member_id' = test.id(2)::text, 'newest first';

  perform test.sign_in(test.id(3));
  perform test.fails('select private.list_archived_goals_for(test.id(10))', '42501');
  perform test.fails(
    $q$select private.get_goal_history_at(test.id(901), null, null, null, '2027-03-01 12:00-06')$q$,
    '42501');
  perform test.sign_in(test.id(5));
  perform test.fails('select private.list_archived_goals_for(test.id(10))', '42501');
  perform test.fails(
    $q$select private.get_check_in_history_at(test.id(10), null, null, '2027-01-08 12:00-06')$q$,
    '42501');
end;
$$;

-- Past check-in periods on a Monday, Wednesday and Friday schedule.
select test.group_at(20, 1, '2027-01-04 00:00-06',
  '{"time_zone":"America/Chicago","check_in":{"schedule":"weekdays","weekday_mask":21}}');
select test.join_at(test.id(20), 2, '2027-01-04 00:00-06');
select test.sign_in(test.id(1));
select private.check_in_at(test.id(20), gen_random_uuid(), '2027-01-04', null, null, '2027-01-04 09:00-06');
select private.check_in_at(test.id(20), gen_random_uuid(), '2027-01-08', null, null, '2027-01-08 09:00-06');
select test.sign_in(test.id(2));
select private.check_in_at(test.id(20), gen_random_uuid(), '2027-01-04', null, null, '2027-01-04 09:00-06');

do $$
declare
  history jsonb;
  periods jsonb;
begin
  perform test.sign_in(test.id(1));
  history := private.get_check_in_history_at(test.id(20), null, null, '2027-01-11 10:00-06');
  periods := history -> 'periods';
  assert history ->> 'first_date' = '2027-01-04' and history ->> 'to' = '2027-01-11';
  assert (select array_agg(p ->> 'period_date') = array['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-11']
    from jsonb_array_elements(periods) p), 'unscheduled days have no period';
  assert (select array_agg(p ->> 'outcome') = array['success', 'fail', 'success', 'pending']
    from jsonb_array_elements(periods) p), periods::text;
  assert (select array_agg(p -> 'group' ->> 'outcome') = array['success', 'fail', 'fail', 'pending']
    from jsonb_array_elements(periods) p), periods::text;
  assert (periods -> 2 ->> 'credited')::boolean and (periods -> 2 -> 'group' ->> 'actual')::integer = 1;

  perform test.sign_in(test.id(2));
  history := private.get_check_in_history_at(
    test.id(20), '2027-01-06', '2027-01-08', '2027-01-11 10:00-06');
  assert jsonb_array_length(history -> 'periods') = 2;
  assert not (history -> 'periods' -> 1 ->> 'credited')::boolean, 'only the viewer''s own credit';
  perform test.fails(
    $q$select private.get_check_in_history_at(test.id(20), '2027-01-09', '2027-01-08', '2027-01-11 10:00-06')$q$,
    '22023', 'invalid_range');
  perform test.fails(
    $q$select private.get_check_in_history_at(test.id(20), '2020-01-01', '2027-01-08', '2027-01-11 10:00-06')$q$,
    '22023', 'invalid_range');
end;
$$;

-- The public functions refuse callers without a membership.
set local role anon;
select test.fails('select public.list_archived_goals(test.id(10))', '42501');
select test.fails('select public.get_check_in_history(test.id(20))', '42501');
reset role;
set local role authenticated;
select test.sign_in(null);
select test.fails('select public.list_archived_goals(test.id(10))', '42501');
select test.fails('select public.get_check_in_history(test.id(20))', '42501');
select test.sign_in(test.id(5));
select test.fails('select public.list_archived_goals(test.id(10))', '42501');
select test.sign_in(test.id(1));
do $$
begin
  assert jsonb_array_length(public.list_archived_goals(test.id(10))) = 2;
  assert public.get_check_in_history(test.id(20), '2027-01-04', '2027-01-04') ->> 'from' = '2027-01-04';
end;
$$;
reset role;

rollback;
