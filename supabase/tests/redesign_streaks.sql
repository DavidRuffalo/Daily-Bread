-- Check-in outcomes, streaks and widgets (TD-02 sections 4, 8 and 9).
-- Group 10 needs 100 percent and group 20 needs 75 percent. Owner 1; members
-- 2, 3 and 4 join on creation day. 2027-01-04 is a Monday; Chicago is UTC-6.
begin;
select test.users(1, 2, 3, 4, 5);
update public.profiles set display_name = 'Ada' where id = test.id(1);
select test.group_at(10, 1, '2027-01-04 09:00-06', '{"check_in":{"widgets":[
  "participation_current","checkin_streak_personal","checkin_streak_group",
  "checkin_total_personal","checkin_total_group"]}}');
select test.group_at(20, 1, '2027-01-04 09:00-06',
  '{"check_in":{"group_threshold":75,"widgets":["checkin_streak_group"]}}');
select test.join_at(test.id(g), m, '2027-01-04 10:00-06')
from unnest(array[10, 20]) g cross join unnest(array[2, 3, 4]) m;

-- Members `who` check in at local noon on `day` in both groups.
create function pg_temp.day(day date, variadic who integer[]) returns void
language plpgsql
as $$
declare
  member integer;
  fixture integer;
begin
  foreach member in array who loop
    foreach fixture in array array[10, 20] loop
      perform test.sign_in(test.id(member));
      perform private.check_in_at(test.id(fixture), gen_random_uuid(), day, null, null,
        (day + time '12:00') at time zone 'America/Chicago');
    end loop;
  end loop;
end;
$$;

select pg_temp.day('2027-01-05', 1, 2, 3, 4);
select pg_temp.day('2027-01-06', 1, 2, 3);
select pg_temp.day('2027-01-07', 1, 2, 3, 4);
select pg_temp.day('2027-01-08', 1, 2, 3, 4);
select pg_temp.day('2027-01-09', 1);

do $$
declare
  at_noon constant timestamptz := '2027-01-09 13:00-06';
  outcomes text[];
  page jsonb;
  widgets jsonb;
begin
  -- Creation day is partial and has nobody eligible (scenario 23): neutral.
  assert (select outcome = 'neutral' and eligible = 0
    from private.group_check_in_outcomes(test.id(10), at_noon) where period_date = '2027-01-04');

  -- Scenario 3: three of four fails at 100 percent and succeeds at 75.
  select array_agg(outcome order by period_date) into outcomes
  from private.group_check_in_outcomes(test.id(10), at_noon);
  assert outcomes = array['neutral', 'success', 'fail', 'success', 'success', 'pending'], outcomes::text;
  select array_agg(outcome order by period_date) into outcomes
  from private.group_check_in_outcomes(test.id(20), at_noon);
  assert outcomes = array['neutral', 'success', 'success', 'success', 'success', 'pending'], outcomes::text;
  assert (select required = 3 and actual = 3 and eligible = 4 and not provisional
    from private.group_check_in_outcomes(test.id(20), at_noon) where period_date = '2027-01-06');
  -- Success in an open period is provisional.
  assert (select outcome = 'success' and provisional
    from private.group_check_in_outcomes(test.id(10), '2027-01-08 13:00-06')
    where period_date = '2027-01-08');

  select array_agg(outcome order by period_date) into outcomes
  from private.personal_check_in_outcomes(test.id(10), test.id(4), at_noon);
  assert outcomes = array['neutral', 'success', 'fail', 'success', 'success', 'pending'], outcomes::text;
  -- An unmet period fails only once it closes.
  assert (select outcome = 'fail'
    from private.personal_check_in_outcomes(test.id(10), test.id(4), '2027-01-10 00:00-06')
    where period_date = '2027-01-09');

  perform test.sign_in(test.id(1));
  page := private.get_group_page_at(test.id(10), at_noon);
  widgets := page -> 'check_in' -> 'widgets';
  assert (widgets -> 'participation_current' ->> 'eligible')::integer = 4;
  assert (widgets -> 'participation_current' ->> 'credited')::integer = 1;
  assert widgets -> 'participation_current' -> 'members' -> 0 ->> 'display_name' = 'Ada';
  assert (widgets -> 'participation_current' -> 'members' -> 0 ->> 'is_you')::boolean;
  assert (widgets -> 'participation_current' -> 'members' -> 0 ->> 'credited')::boolean;
  assert (widgets -> 'checkin_streak_personal' ->> 'current')::integer = 5;
  assert (widgets -> 'checkin_streak_personal' ->> 'longest')::integer = 5;
  assert widgets -> 'checkin_streak_personal' -> 'today' ->> 'outcome' = 'success';
  assert (widgets -> 'checkin_streak_group' ->> 'current')::integer = 2;
  assert (widgets -> 'checkin_streak_group' ->> 'longest')::integer = 2;
  assert (widgets -> 'checkin_streak_group' ->> 'threshold')::integer = 100;
  assert widgets -> 'checkin_streak_group' -> 'today' ->> 'outcome' = 'pending';
  assert (widgets -> 'checkin_streak_group' -> 'today' ->> 'required')::integer = 4;
  assert (widgets -> 'checkin_total_personal' ->> 'total')::integer = 5;
  assert (widgets -> 'checkin_total_group' ->> 'total')::integer = 16;
  -- Only selected widgets are computed.
  widgets := private.get_group_page_at(test.id(20), at_noon) -> 'check_in' -> 'widgets';
  assert (select array_agg(k) = array['checkin_streak_group'] from jsonb_object_keys(widgets) k);
  assert (widgets -> 'checkin_streak_group' ->> 'current')::integer = 4;
end;
$$;

-- Scenarios 14, 15 and 25: a departure and a newcomer during the 10th.
select pg_temp.day('2027-01-09', 2, 3, 4);
select test.leave_at(test.id(10), 4, '2027-01-10 08:00-06');
select test.join_at(test.id(10), 5, '2027-01-10 09:00-06');
select test.sign_in(test.id(n)), private.check_in_at(
  test.id(10), gen_random_uuid(), '2027-01-10', null, null, '2027-01-10 12:00-06')
from unnest(array[1, 2, 3]) n;

do $$
declare
  participation jsonb;
begin
  -- The leaver drops out of the open period; the newcomer is not yet expected.
  assert (select eligible = 3 and actual = 3 and outcome = 'success'
    from private.group_check_in_outcomes(test.id(10), '2027-01-10 13:00-06')
    where period_date = '2027-01-10');
  -- Leaving afterwards does not alter closed populations.
  assert (select eligible = 4 and actual = 4
    from private.group_check_in_outcomes(test.id(10), '2027-01-10 13:00-06')
    where period_date = '2027-01-09');
  perform test.sign_in(test.id(1));
  participation := private.get_group_page_at(test.id(10), '2027-01-10 13:00-06')
    -> 'check_in' -> 'widgets' -> 'participation_current';
  assert (participation ->> 'eligible')::integer = 3;
  assert jsonb_array_length(participation -> 'members') = 4;
  assert (select count(*) = 1 from jsonb_array_elements(participation -> 'members') m
    where not (m ->> 'expected')::boolean);

  -- A missed partial period is neutral; the next full one counts.
  assert (select outcome = 'neutral'
    from private.personal_check_in_outcomes(test.id(10), test.id(5), '2027-01-11 12:00-06')
    where period_date = '2027-01-10');
  assert (select outcome = 'fail'
    from private.personal_check_in_outcomes(test.id(10), test.id(5), '2027-01-12 12:00-06')
    where period_date = '2027-01-11');
end;
$$;

-- Q5: absence neither extends nor breaks a rejoined member's streak.
select test.join_at(test.id(10), 4, '2027-01-12 12:00-06');
select test.sign_in(test.id(4));
select private.check_in_at(test.id(10), gen_random_uuid(), '2027-01-13', null, null, '2027-01-13 12:00-06');

do $$
declare
  outcomes text[];
begin
  select array_agg(outcome order by period_date) into outcomes
  from private.personal_check_in_outcomes(test.id(10), test.id(4), '2027-01-13 13:00-06')
  where period_date >= '2027-01-08';
  assert outcomes = array['success', 'success', 'neutral', 'neutral', 'neutral', 'success'], outcomes::text;
  -- The failure on the 6th still ends the first run; the absence does not.
  assert (select s.current_streak = 4 and s.longest_streak = 4 from private.streak_summary(array(
    select outcome from private.personal_check_in_outcomes(test.id(10), test.id(4), '2027-01-13 13:00-06')
    order by period_date)) s);

  -- Threshold rounding and the run summary itself.
  assert (select s.current_streak = 2 and s.longest_streak = 2 from private.streak_summary(
    array['success', 'fail', 'success', 'neutral', 'success', 'pending']) s);
  assert (select s.current_streak = 0 and s.longest_streak = 3 from private.streak_summary(
    array['success', 'success', 'success', 'fail']) s);
  assert (select s.current_streak = 0 and s.longest_streak = 0
    from private.streak_summary(array[]::text[]) s);
end;
$$;

rollback;
