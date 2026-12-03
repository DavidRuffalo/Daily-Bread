-- Goal definitions, methods, timelines and reporting states (TD-02 sections 6
-- and 13). 2027-01-04 is a Monday; Chicago is UTC-6. Owner 1, members 2 and 3.
begin;
select test.users(1, 2, 3);

create function pg_temp.errors(definition jsonb, source jsonb default null) returns text[]
language sql
as $$
  select coalesce(array_agg((e ->> 'path') || ':' || (e ->> 'code')), '{}')
  from jsonb_array_elements(private.normalize_goal_definition(definition, source) -> 'errors') e
$$;

create function pg_temp.widgets(definition jsonb, source jsonb default null) returns jsonb
language sql
as $$ select private.normalize_goal_definition(definition, source) -> 'definition' -> 'widgets' $$;

do $$
declare
  fixture record;
  miles constant jsonb := '{"method":"add","unit":"miles"}';
  source constant text := '"source_goal_id":"ee000000-0000-4000-8000-000000000001"';
begin
  -- Defaults of 07 section 6; every streak starts deselected.
  for fixture in select * from (values
    ('{"name":"A","method":"complete","rhythm":"daily"}', '["completion_calendar"]'),
    ('{"name":"A","method":"complete","rhythm":"one_time"}', '[]'),
    ('{"name":"A","method":"add","rhythm":"weekly","unit":"km","target":5}', '["accomplishments_group"]'),
    ('{"name":"A","method":"add","rhythm":"weekly","unit":"km","target":5,"scope":"personal"}', '[]'),
    ('{"name":"A","method":"update","rhythm":"one_time","unit":"$","target":0,"direction":"decrease"}',
      '["measurement_history"]'),
    ('{"name":"A","method":"add","unit":"bags","participation":"collective","collective_rhythm":"one_time","collective_target":9}',
      '["accomplishments_group","contribution_breakdown"]'),
    ('{"name":"A","method":"complete","rhythm":"daily","participation":"both","collective_rhythm":"one_time","collective_target":100}',
      '["completion_calendar","contribution_breakdown"]'),
    ('{"name":"A","kind":"independent_campaign","method":"add","unit":"birds","collective_target":3}',
      '["accomplishments_group","contribution_breakdown"]'),
    ('{"name":"A","kind":"independent_campaign","method":"complete","collective_target":3}',
      '["contribution_breakdown"]')
  ) f(definition, expected) loop
    assert pg_temp.errors(fixture.definition::jsonb) = '{}',
      fixture.definition || ' ' || pg_temp.errors(fixture.definition::jsonb)::text;
    assert pg_temp.widgets(fixture.definition::jsonb) = fixture.expected::jsonb,
      fixture.definition || ' ' || pg_temp.widgets(fixture.definition::jsonb)::text;
  end loop;
  assert pg_temp.widgets(('{"name":"S","kind":"linked_campaign","collective_target":50,' || source || '}')::jsonb,
    miles) = '[]', 'a linked campaign preselects nothing';

  for fixture in select * from (values
    ('{}', 'name:required'),
    ('{"name":"A"}', 'method:required'),
    ('{"name":"A","method":"update","participation":"collective"}', 'participation:incompatible'),
    ('{"name":"A","method":"update","participation":"both"}', 'participation:incompatible'),
    ('{"name":"A","method":"complete"}', 'rhythm:required'),
    ('{"name":"A","method":"complete","rhythm":"daily","target":2}', 'target:out_of_range'),
    ('{"name":"A","method":"complete","rhythm":"weekly","target":8}', 'target:out_of_range'),
    ('{"name":"A","method":"complete","rhythm":"weekly","target":1.5}', 'target:out_of_range'),
    ('{"name":"A","method":"complete","rhythm":"every_30_days","target":31}', 'target:out_of_range'),
    ('{"name":"A","method":"complete","rhythm":"weekly"}', 'target:required'),
    ('{"name":"A","method":"complete","rhythm":"daily","unit":"x"}', 'unit:not_applicable'),
    ('{"name":"A","method":"add","rhythm":"weekly","target":1}', 'unit:required'),
    ('{"name":"A","method":"add","rhythm":"weekly","unit":"km","target":0}', 'target:out_of_range'),
    ('{"name":"A","method":"add","rhythm":"weekly","unit":"km","target":1.00001}', 'target:out_of_range'),
    ('{"name":"A","method":"add","rhythm":"weekly","unit":"km","target":1000000000000}', 'target:out_of_range'),
    ('{"name":"A","method":"update","rhythm":"daily","unit":"kg","target":1}', 'direction:required'),
    ('{"name":"A","method":"complete","rhythm":"daily","personalized":true}', 'personalized:incompatible'),
    ('{"name":"A","method":"complete","rhythm":"weekly","target":2,"deadline_date":"2027-03-01"}',
      'deadline_date:not_applicable'),
    ('{"name":"A","method":"complete","rhythm":"one_time","deadline_date":"2027-02-30"}',
      'deadline_date:invalid'),
    ('{"name":"A","method":"complete","rhythm":"daily","response_prompt":"Why?"}',
      'response_prompt:not_applicable'),
    ('{"name":"A","method":"complete","participation":"collective","collective_rhythm":"weekly"}',
      'collective_target:required'),
    ('{"name":"A","kind":"independent_campaign","method":"add","unit":"x","collective_rhythm":"weekly","collective_target":1}',
      'collective_rhythm:invalid'),
    ('{"name":"A","scope":"personal","method":"complete","rhythm":"daily","group_threshold":50}',
      'group_threshold:not_applicable'),
    ('{"name":"A","scope":"personal","method":"complete","rhythm":"daily","participation":"both","collective_rhythm":"daily","collective_target":1}',
      'participation:incompatible'),
    ('{"name":"A","scope":"personal","method":"complete","rhythm":"daily","widgets":["goal_streak_group"]}',
      'widgets:incompatible_widgets:goal_streak_group'),
    ('{"name":"A","method":"complete","rhythm":"one_time","widgets":["goal_streak_personal"]}',
      'widgets:incompatible_widgets:goal_streak_personal'),
    ('{"name":"A","method":"complete","rhythm":"daily","source_goal_id":"x"}',
      'source_goal_id:not_applicable'),
    ('{"name":7,"method":"complete","rhythm":"daily"}', 'name:invalid_type'),
    ('{"name":"A","method":"complete","rhythm":"daily","surprise":1}', 'surprise:unknown_field')
  ) f(definition, expected) loop
    assert fixture.expected = any (pg_temp.errors(fixture.definition::jsonb)),
      fixture.definition || ' ' || pg_temp.errors(fixture.definition::jsonb)::text;
  end loop;
  assert 'method:source_mismatch' = any (pg_temp.errors(
    ('{"name":"S","kind":"linked_campaign","method":"complete","collective_target":5,' || source || '}')::jsonb, miles));
  assert 'response_mode:not_applicable' = any (pg_temp.errors(
    ('{"name":"S","kind":"linked_campaign","response_mode":"optional","collective_target":5,' || source || '}')::jsonb, miles));
  -- Zero and negative measurement targets are legitimate.
  assert pg_temp.errors('{"name":"A","method":"update","rhythm":"daily","unit":"C","target":-4.5,"direction":"decrease"}') = '{}';
end;
$$;

select test.group_at(10, 1, '2027-01-04 09:00-06');
select test.join_at(test.id(10), m, '2027-01-04 09:30-06') from unnest(array[2, 3]) m;
select test.goal_at(number, 10, 1, '2027-01-04 10:00-06', definition::jsonb) from (values
  (301, '{"name":"Read","method":"complete","rhythm":"daily"}'),
  (302, '{"name":"Train","method":"complete","rhythm":"weekly","target":3}'),
  (303, '{"name":"Run","method":"add","rhythm":"weekly","unit":"miles","target":10}'),
  (304, '{"name":"Savings","method":"update","rhythm":"one_time","unit":"dollars","target":1000,"direction":"increase"}'),
  (305, '{"name":"Weight","method":"update","rhythm":"weekly","unit":"kg","target":70,"direction":"decrease"}'),
  (306, '{"name":"Books","method":"add","rhythm":"one_time","unit":"books","target":5}'),
  (308, '{"name":"Diet","method":"complete","rhythm":"daily","response_mode":"required","response_prompt":"What did you eat?"}'),
  (309, '{"name":"Sign up","method":"complete","rhythm":"one_time"}')
) f(number, definition);
select test.goal_at(307, 10, 1, '2027-01-15 10:00-06',
  '{"name":"Month","method":"complete","rhythm":"every_30_days","target":30}');

do $$
declare
  noon constant timestamptz := '2027-01-05 12:00-06';
  view jsonb;
  result jsonb;
begin
  -- A missing report is unreported, never a failure.
  assert test.goal_view(301, 2, noon) -> 'me' ->> 'state' = 'unreported';
  result := test.record_at(301, 2, noon, 'incomplete');
  assert result -> 'goal' -> 'me' ->> 'state' = 'reported_incomplete';
  assert (result ->> 'check_in_credited')::boolean, 'an incomplete report earns the quick check-in';
  perform test.fails($q$select test.record_at(301, 2, '2027-01-05 13:00-06', 'incomplete')$q$,
    'PT409', 'already_completed');
  result := test.record_at(301, 2, '2027-01-05 14:00-06', 'complete');
  assert result -> 'goal' -> 'me' ->> 'state' = 'met';
  assert (result -> 'goal' -> 'me' ->> 'completed')::boolean;
  perform test.fails($q$select test.record_at(301, 2, '2027-01-05 15:00-06', 'complete')$q$,
    'PT409', 'already_completed');
  perform test.fails($q$select test.record_at(301, 2, '2027-01-05 15:00-06', 'incomplete')$q$,
    'PT409', 'already_completed');
  assert (select count(*) = 1 from public.check_in_credits
    where group_id = test.id(10) and user_id = test.id(2) and source = 'goal_activity');
  assert not exists (select 1 from public.community_posts), 'progress never posts';

  perform test.fails($q$select test.record_at(301, 3, '2027-01-05 12:00-06', 'add', 1)$q$,
    '22023', 'invalid_kind');
  perform test.fails($q$select test.record_at(301, 3, '2027-01-05 12:00-06', 'complete', 1)$q$,
    '22023', 'invalid_amount');
  perform test.fails($q$select test.record_at(303, 3, '2027-01-05 12:00-06', 'add', 0)$q$,
    '22023', 'invalid_amount');
  perform test.fails($q$select test.record_at(303, 3, '2027-01-05 12:00-06', 'add', 'NaN')$q$,
    '22023', 'invalid_amount');
  perform test.fails($q$select test.record_at(303, 3, '2027-01-05 12:00-06', 'add')$q$,
    '22023', 'invalid_amount');
  perform test.fails(
    $q$select test.record_at(301, 3, '2027-01-05 12:00-06', 'complete', null, 'Words')$q$,
    '22023', 'response_not_accepted');

  -- Distinct completion days within a week.
  perform test.record_at(302, 2, '2027-01-05 12:00-06', 'complete');
  perform test.record_at(302, 2, '2027-01-06 12:00-06', 'complete');
  view := test.goal_view(302, 2, '2027-01-06 13:00-06');
  assert view -> 'me' ->> 'state' = 'in_progress' and (view -> 'me' ->> 'actual')::numeric = 2;
  perform test.record_at(302, 2, '2027-01-07 12:00-06', 'complete');
  assert test.goal_view(302, 2, '2027-01-07 13:00-06') -> 'me' ->> 'state' = 'met';
  -- A new week starts empty; the closed week stays met.
  assert test.goal_view(302, 2, '2027-01-11 00:00-06') -> 'me' ->> 'state' = 'unreported';

  -- Additions sum and keep their excess.
  perform test.record_at(303, 2, '2027-01-05 12:00-06', 'add', 4.5);
  result := test.record_at(303, 2, '2027-01-05 12:30-06', 'add', 6);
  assert (result -> 'goal' -> 'me' ->> 'actual')::numeric = 10.5;
  assert (result -> 'goal' -> 'me' ->> 'met')::boolean;

  -- Scenario 7: the latest value counts, history keeps both, and nothing sums.
  perform test.record_at(304, 2, '2027-01-05 12:00-06', 'update', 450);
  result := test.record_at(304, 2, '2027-01-06 12:00-06', 'update', 600);
  view := result -> 'goal';
  assert (view -> 'me' ->> 'actual')::numeric = 600 and (view -> 'me' ->> 'baseline')::numeric = 450;
  assert (view -> 'me' ->> 'ratio')::numeric = 0.2727, view -> 'me' ->> 'ratio';
  assert jsonb_array_length(view -> 'widgets' -> 'measurement_history' -> 'entries') = 2;
  result := test.record_at(304, 2, '2027-01-07 12:00-06', 'update', 1000);
  assert (result -> 'goal' -> 'me' ->> 'met')::boolean;
  result := test.record_at(304, 2, '2027-01-08 12:00-06', 'update', 900);
  assert (result -> 'goal' -> 'me' ->> 'met')::boolean, 'a one-time goal finishes at first attainment';
  assert (select count(*) = 1 from public.goal_member_achievements where goal_id = test.id(304));

  -- A decreasing measurement, and regression below the baseline clamps to zero.
  perform test.record_at(305, 2, '2027-01-05 12:00-06', 'update', 80);
  result := test.record_at(305, 2, '2027-01-05 13:00-06', 'update', 75);
  assert (result -> 'goal' -> 'me' ->> 'ratio')::numeric = 0.5;
  result := test.record_at(305, 2, '2027-01-05 14:00-06', 'update', 85);
  assert (result -> 'goal' -> 'me' ->> 'ratio')::numeric = 0;
  assert (result -> 'goal' -> 'me' ->> 'actual')::numeric = 85, 'actual values are kept';
  assert (test.record_at(305, 2, '2027-01-05 15:00-06', 'update', 70) -> 'goal' -> 'me' ->> 'met')::boolean;
  view := test.goal_view(305, 2, '2027-01-12 12:00-06');
  assert view -> 'me' ->> 'state' = 'unreported' and view -> 'me' ->> 'actual' is null,
    'a new period needs a new observation';
  assert (view -> 'me' ->> 'baseline')::numeric = 80;
  -- A baseline that already meets the target shows achieved without a percentage.
  result := test.record_at(305, 3, '2027-01-05 12:00-06', 'update', 69);
  assert (result -> 'goal' -> 'me' ->> 'met')::boolean and result -> 'goal' -> 'me' ->> 'ratio' is null;

  -- A one-time total accumulates across weeks and stays met.
  perform test.record_at(306, 2, '2027-01-05 12:00-06', 'add', 3);
  assert test.goal_view(306, 2, '2027-01-19 12:00-06') -> 'me' ->> 'state' = 'in_progress';
  assert (test.record_at(306, 2, '2027-01-19 12:00-06', 'add', 2) -> 'goal' -> 'me' ->> 'met')::boolean;
  result := test.record_at(306, 2, '2027-01-20 12:00-06', 'add', 1);
  assert (result -> 'goal' -> 'me' ->> 'actual')::numeric = 6;

  -- Scenario 26 for one member: completing once is final.
  perform test.record_at(309, 2, '2027-01-05 12:00-06', 'complete');
  perform test.fails($q$select test.record_at(309, 2, '2027-01-12 12:00-06', 'complete')$q$,
    'PT409', 'already_completed');
  assert (test.goal_view(309, 2, '2027-02-12 12:00-06') -> 'me' ->> 'met')::boolean;

  -- Scenario 9: success needs the response; an incomplete report does not.
  perform test.fails($q$select test.record_at(308, 3, '2027-01-06 12:00-06', 'complete')$q$,
    '22023', 'response_required');
  result := test.record_at(308, 3, '2027-01-06 12:00-06', 'incomplete');
  assert (result ->> 'check_in_credited')::boolean;
  perform test.sign_in(test.id(3));
  perform test.fails($q$select private.record_goal_activity_at(test.id(308), gen_random_uuid(),
    '2027-01-07', 'complete', null, 'Greens', 'An old question', '2027-01-07 12:00-06')$q$,
    'PT409', 'prompt_changed');
  result := test.record_at(308, 3, '2027-01-07 12:00-06', 'complete', null, '  Greens  ');
  assert result -> 'activity' ->> 'response' = 'Greens';
  assert result -> 'activity' ->> 'response_prompt' = 'What did you eat?';
  assert not exists (select 1 from public.community_posts), 'a goal response stays on its record';
  assert private.goal_prompt((select x from public.goals x where id = test.id(301))) is null;

  perform test.sign_in(test.id(2));
  perform test.fails($q$select private.record_goal_activity_at(test.id(301), gen_random_uuid(),
    '2027-01-08', 'complete', null, null, null, '2027-01-09 00:00-06')$q$, 'PT409', 'date_changed');

  -- Scenario 13: cycles anchored on 15 January, unaffected by calendar months.
  assert (select w.period_date = '2027-01-15' and w.closes_at = '2027-02-14 00:00-06'
    from public.goals x, private.goal_window_at(x, 'individual', 'America/Chicago', '2027-02-13 23:59-06') w
    where x.id = test.id(307));
  assert (select w.period_date = '2027-02-14' and w.closes_at = '2027-03-16 00:00-05'
    from public.goals x, private.goal_window_at(x, 'individual', 'America/Chicago', '2027-02-14 00:00-06') w
    where x.id = test.id(307));
  perform test.record_at(307, 2, '2027-01-31 12:00-06', 'complete');
  perform test.record_at(307, 2, '2027-02-01 12:00-06', 'complete');
  view := test.goal_view(307, 2, '2027-02-01 13:00-06');
  assert (view -> 'me' ->> 'actual')::numeric = 2 and view -> 'me' -> 'period' ->> 'date' = '2027-01-15';

  perform test.sign_in(test.id(2));
  result := private.get_goal_history_at(test.id(304), null, null, null, '2027-01-09 12:00-06');
  assert jsonb_array_length(result -> 'records') = 4 and jsonb_array_length(result -> 'periods') = 1;
  result := private.get_goal_history_at(test.id(302), null, null, null, '2027-01-12 12:00-06');
  assert jsonb_path_query_array(result, '$.periods[*].outcome') = '["success","pending"]',
    (result -> 'periods')::text;
  perform test.sign_in(test.id(3));
  result := private.get_goal_history_at(test.id(302), null, null, test.id(2), '2027-01-12 12:00-06');
  assert jsonb_array_length(result -> 'records') = 3 and not (result -> 'member' ->> 'is_you')::boolean;
  assert not (result -> 'records' -> 0 ->> 'can_correct')::boolean;
end;
$$;

-- Scenarios 2 and 8: off-day work counts for its goal but earns no check-in,
-- and goal progress never answers a guided question.
select test.group_at(20, 1, '2027-01-04 09:00-06', '{"check_in":{"schedule":"weekdays","weekday_mask":1}}');
select test.group_at(30, 1, '2027-01-04 09:00-06', '{"check_in":{"mode":"guided","question":"How was it?"}}');
select test.goal_at(321, 20, 1, '2027-01-04 10:00-06', '{"name":"Study","method":"add","rhythm":"weekly","unit":"hours","target":5}');
select test.goal_at(331, 30, 1, '2027-01-04 10:00-06', '{"name":"Walk","method":"complete","rhythm":"daily"}');

do $$
declare
  result jsonb;
begin
  result := test.record_at(321, 1, '2027-01-05 12:00-06', 'add', 2);
  assert not (result ->> 'check_in_credited')::boolean and (result -> 'goal' -> 'me' ->> 'actual')::numeric = 2;
  result := test.record_at(331, 1, '2027-01-05 12:00-06', 'complete');
  assert not (result ->> 'check_in_credited')::boolean;
  assert (private.get_group_page_at(test.id(30), '2027-01-05 13:00-06')
    -> 'check_in' -> 'me' ->> 'answer_required')::boolean;
  assert not exists (select 1 from public.check_in_credits where group_id in (test.id(20), test.id(30)));
end;
$$;

rollback;
