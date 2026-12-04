-- Goal streak outcomes and widgets (TD-02 section 8). Owner 1; members 2, 3
-- and 4 join on creation day, so nobody is eligible that day.
-- 2027-01-04 is a Monday; Chicago is UTC-6.
begin;
select test.users(1, 2, 3, 4, 5);
select test.group_at(10, 1, '2027-01-04 09:00-06');
select test.join_at(test.id(10), m, '2027-01-04 09:30-06') from unnest(array[2, 3, 4]) m;
select test.goal_at(601, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Read","method":"complete","rhythm":"daily","widgets":["goal_streak_personal","goal_streak_group"]}');
select test.goal_at(602, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Read, three quarters","method":"complete","rhythm":"daily","group_threshold":75,"widgets":["goal_streak_group"]}');
select test.goal_at(603, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Twice and together","method":"complete","rhythm":"weekly","target":2,"participation":"both","collective_rhythm":"daily","collective_target":1,"widgets":["goal_streak_group"]}');
select test.goal_at(604, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Ten bags","method":"add","unit":"bags","participation":"collective","collective_rhythm":"daily","collective_target":10,"widgets":["goal_streak_group"]}');

-- Members `who` complete `goal` at local noon on `day`.
create function pg_temp.done(goal integer, day date, variadic who integer[]) returns void
language plpgsql
as $$
declare
  member integer;
begin
  foreach member in array who loop
    perform test.record_at(goal, member, (day + time '12:00') at time zone 'America/Chicago', 'complete');
  end loop;
end;
$$;

select pg_temp.done(601, '2027-01-05', 1, 2, 3);
select pg_temp.done(602, '2027-01-05', 1, 2, 3);
select test.record_at(604, 2, '2027-01-05 12:00-06', 'add', 12);

do $$
declare
  streak jsonb;
begin
  -- Scenario 23: nobody eligible is neutral. Scenario 3: no reset before close.
  assert test.group_outcomes(601, '2027-01-05 13:00-06') = array['neutral', 'pending'];
  assert test.group_outcomes(602, '2027-01-05 13:00-06') = array['neutral', 'success'];
  streak := test.goal_view(602, 1, '2027-01-05 13:00-06') -> 'widgets' -> 'goal_streak_group';
  assert (streak ->> 'current')::integer = 1 and (streak ->> 'threshold')::integer = 75, streak::text;
  assert (streak -> 'today' ->> 'provisional')::boolean;
  assert (streak -> 'today' ->> 'eligible')::integer = 4;
  assert (streak -> 'today' ->> 'required')::numeric = 3 and (streak -> 'today' ->> 'actual')::numeric = 3;
  assert test.group_outcomes(601, '2027-01-06 00:00-06') = array['neutral', 'fail', 'pending'];
  assert test.group_outcomes(602, '2027-01-06 00:00-06') = array['neutral', 'success', 'pending'];

  -- Collective-only: the total against the target, regardless of membership.
  assert test.group_outcomes(604, '2027-01-05 13:00-06') = array['neutral', 'success'];
  streak := test.goal_view(604, 1, '2027-01-05 13:00-06') -> 'widgets' -> 'goal_streak_group';
  assert streak ->> 'basis' = 'collective' and streak ->> 'threshold' is null, streak::text;
  assert (streak -> 'today' ->> 'required')::numeric = 10 and (streak -> 'today' ->> 'actual')::numeric = 12;
end;
$$;

select pg_temp.done(601, '2027-01-06', 1, 2, 3, 4);
select test.record_at(604, 2, '2027-01-06 12:00-06', 'add', 5);
-- Scenario 25: a newcomer is not expected in the period they join.
select test.join_at(test.id(10), 5, '2027-01-06 13:00-06');
-- Scenario 15: a departing member leaves the open period; their work stays.
select pg_temp.done(601, '2027-01-07', 4, 1, 2, 3, 5);
select test.leave_at(test.id(10), 4, '2027-01-07 15:00-06');
select pg_temp.done(601, '2027-01-09', 1, 2, 3, 5);

do $$
declare
  at_noon constant timestamptz := '2027-01-09 13:00-06';
  outcomes text[];
  streak jsonb;
begin
  outcomes := test.group_outcomes(601, at_noon);
  assert outcomes = array['neutral', 'fail', 'success', 'success', 'fail', 'success'], outcomes::text;
  assert (select o.eligible = 4 and o.actual = 4 from public.goals g,
    private.group_goal_outcomes(g, 'America/Chicago', at_noon) o
    where g.id = test.id(601) and o.period_date = '2027-01-07');
  assert (select count(*) = 5 from public.goal_activity
    where goal_id = test.id(601) and local_date = '2027-01-07');

  -- A neutral partial period neither extends nor breaks a run.
  outcomes := test.outcomes(601, 1, at_noon);
  assert outcomes = array['neutral', 'success', 'success', 'success', 'fail', 'success'], outcomes::text;
  streak := test.goal_view(601, 1, at_noon) -> 'widgets' -> 'goal_streak_personal';
  assert (streak ->> 'current')::integer = 1 and (streak ->> 'longest')::integer = 3, streak::text;
  assert streak -> 'today' ->> 'outcome' = 'success';
  streak := test.goal_view(601, 1, at_noon) -> 'widgets' -> 'goal_streak_group';
  assert (streak ->> 'current')::integer = 1 and (streak ->> 'longest')::integer = 2, streak::text;
  outcomes := test.outcomes(601, 5, at_noon);
  assert outcomes = array['neutral', 'neutral', 'neutral', 'success', 'fail', 'success'], outcomes::text;
  -- Pending neither extends nor breaks.
  streak := test.goal_view(601, 1, '2027-01-10 09:00-06') -> 'widgets' -> 'goal_streak_personal';
  assert (streak ->> 'current')::integer = 1 and streak -> 'today' ->> 'outcome' = 'pending', streak::text;
end;
$$;

-- Scenario 24: a goal that is both uses the individual rule only.
select pg_temp.done(603, '2027-01-12', 1);
-- Scenario 17: a weekly goal created on a Thursday starts with a partial week.
select test.goal_at(605, 10, 1, '2027-01-14 10:00-06',
  '{"name":"Weekly","method":"complete","rhythm":"weekly","target":1,"widgets":["goal_streak_personal"]}');
select pg_temp.done(605, '2027-01-15', 2);

do $$
declare
  at_noon constant timestamptz := '2027-01-25 12:00-06';
  outcomes text[];
begin
  outcomes := test.group_outcomes(603, at_noon);
  assert outcomes = array['neutral', 'fail', 'fail', 'pending'], outcomes::text;
  assert (select o.actual = 0 and o.required = 4 from public.goals g,
    private.group_goal_outcomes(g, 'America/Chicago', at_noon) o
    where g.id = test.id(603) and o.period_date = '2027-01-11');
  outcomes := test.outcomes(605, 1, at_noon);
  assert outcomes = array['neutral', 'fail', 'pending'], outcomes::text;
  outcomes := test.outcomes(605, 2, at_noon);
  assert outcomes = array['success', 'fail', 'pending'], outcomes::text;
end;
$$;

-- Archiving truncates the open period: success if already met, else neutral.
select test.goal_at(606, 10, 1, '2027-01-25 08:00-06',
  '{"name":"Kept","method":"complete","rhythm":"daily","widgets":["goal_streak_personal","goal_streak_group"]}');
select test.goal_at(607, 10, 1, '2027-01-25 08:00-06',
  '{"name":"Dropped","method":"complete","rhythm":"daily"}');
select pg_temp.done(606, '2027-01-26', 1, 2, 3, 5);
select test.sign_in(test.id(1));
select private.archive_goal_at(test.id(g), 1, '2027-01-26 14:00-06') from unnest(array[606, 607]) g;

do $$
declare
  outcomes text[];
begin
  outcomes := test.group_outcomes(606, '2027-01-30 12:00-06');
  assert outcomes = array['neutral', 'success'], outcomes::text;
  assert (select not o.provisional from public.goals g,
    private.group_goal_outcomes(g, 'America/Chicago', '2027-01-30 12:00-06') o
    where g.id = test.id(606) and o.period_date = '2027-01-26');
  assert test.outcomes(606, 1, '2027-01-30 12:00-06') = array['neutral', 'success'];
  assert test.group_outcomes(607, '2027-01-30 12:00-06') = array['neutral', 'neutral'];
  assert test.outcomes(607, 1, '2027-01-30 12:00-06') = array['neutral', 'neutral'];
end;
$$;

-- Scenario 9: an incomplete report earns check-in credit but not the goal.
select test.goal_at(608, 10, 1, '2027-02-01 08:00-06',
  '{"name":"Diet","method":"complete","rhythm":"daily","response_mode":"required","response_prompt":"Ate well?","widgets":["goal_streak_personal"]}');
select test.record_at(608, 2, '2027-02-02 12:00-06', 'incomplete', null, 'Skipped lunch');

do $$
begin
  assert (select o.outcome = 'success'
    from private.personal_check_in_outcomes(test.id(10), test.id(2), '2027-02-03 12:00-06') o
    where o.period_date = '2027-02-02');
  assert test.outcomes(608, 2, '2027-02-03 12:00-06') = array['neutral', 'fail', 'pending'];
end;
$$;

-- One-time goals have no streak.
select test.goal_at(609, 10, 1, '2027-02-03 08:00-06',
  '{"name":"Once","method":"complete","rhythm":"one_time"}');
do $$
begin
  assert test.outcomes(609, 1, '2027-02-04 12:00-06') is null;
  assert test.group_outcomes(609, '2027-02-04 12:00-06') is null;
  perform test.fails(
    $q$select test.goal_at(610, 10, 1, '2027-02-03 08:00-06',
      '{"name":"No","method":"complete","rhythm":"one_time","widgets":["goal_streak_personal"]}')$q$,
    '22023');
end;
$$;

rollback;
