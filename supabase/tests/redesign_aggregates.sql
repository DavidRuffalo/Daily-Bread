-- Group and personal metrics (TD-02 section 9). 2027-01-04 is a Monday; the
-- goals start the week before, so the week of the 11th has a full population.
begin;
select test.users(1, 2, 3, 4, 5);
update public.profiles set display_name = 'Ada' where id = test.id(1);
update public.profiles set display_name = 'Ben' where id = test.id(2);
select test.group_at(10, 1, '2027-01-04 09:00-06', '{"personal_goals_allowed":true}');
select test.join_at(test.id(10), m, '2027-01-04 09:30-06') from unnest(array[2, 3]) m;
select test.goal_at(501, 10, 1, '2027-01-04 10:00-06',
  '{"name":"Workouts","method":"add","rhythm":"weekly","unit":"workouts","target":4,"participation":"both","collective_rhythm":"weekly","collective_target":20,
    "widgets":["accomplishments_personal","accomplishments_group","combined_attainment","members_meeting_targets","contribution_breakdown","progress_history_personal","collective_milestone_detail"]}');
select test.goal_at(502, 10, 2, '2027-01-04 10:00-06',
  '{"name":"My workouts","scope":"personal","method":"add","rhythm":"weekly","unit":"workouts","target":1}');

select test.record_at(501, 1, '2027-01-11 12:00-06', 'add', 8);
select test.record_at(501, 2, '2027-01-11 12:00-06', 'add', 2);
select test.record_at(501, 3, '2027-01-11 12:00-06', 'add', 3);
select test.record_at(502, 2, '2027-01-11 12:00-06', 'add', 50);

do $$
declare
  view jsonb;
  widgets jsonb;
begin
  -- Scenario 4: 13 in total, 9 of 12 attained, one of three met.
  view := test.goal_view(501, 2, '2027-01-12 12:00-06');
  widgets := view -> 'widgets';
  assert (widgets -> 'combined_attainment' ->> 'numerator')::numeric = 9, widgets::text;
  assert (widgets -> 'combined_attainment' ->> 'denominator')::numeric = 12;
  assert (widgets -> 'combined_attainment' ->> 'ratio')::numeric = 0.75;
  assert (widgets -> 'combined_attainment' ->> 'total')::numeric = 13;
  assert (widgets -> 'combined_attainment' ->> 'met')::integer = 1;
  assert (widgets -> 'combined_attainment' ->> 'eligible')::integer = 3;
  assert (widgets -> 'members_meeting_targets' ->> 'met')::integer = 1;
  assert widgets -> 'members_meeting_targets' -> 'members' -> 0 ->> 'display_name' = 'Ada';
  assert (widgets -> 'accomplishments_group' ->> 'total')::numeric = 13, 'personal goals add nothing';
  assert (widgets -> 'accomplishments_personal' ->> 'total')::numeric = 2;
  assert (widgets -> 'contribution_breakdown' ->> 'total')::numeric = 13;
  assert widgets -> 'contribution_breakdown' -> 'former' = 'null'::jsonb;
  assert jsonb_path_query_array(widgets, '$.contribution_breakdown.members[*].amount') = '[8, 2, 3]';
  assert (widgets -> 'collective_milestone_detail' ->> 'ratio')::numeric = 0.65;
  assert jsonb_array_length(widgets -> 'progress_history_personal' -> 'periods') = 2;
  assert (view -> 'collective' ->> 'my_contribution')::numeric = 2;
end;
$$;

-- Scenario 14: a Friday joiner contributes at once and is expected next week.
select test.record_at(501, 2, '2027-01-12 12:00-06', 'add', 2);
select test.record_at(501, 3, '2027-01-12 12:00-06', 'add', 1);
select test.join_at(test.id(10), 4, '2027-01-15 08:00-06');
select test.record_at(501, 4, '2027-01-15 12:00-06', 'add', 1);

do $$
declare
  widgets jsonb;
begin
  widgets := test.goal_view(501, 4, '2027-01-15 13:00-06') -> 'widgets';
  assert (widgets -> 'combined_attainment' ->> 'total')::numeric = 17;
  assert (widgets -> 'combined_attainment' ->> 'eligible')::integer = 3;
  assert (widgets -> 'members_meeting_targets' -> 'members' -> 3 ->> 'expected')::boolean = false;
  assert (test.goal_view(501, 4, '2027-01-15 13:00-06') -> 'me' ->> 'partial')::boolean;
  widgets := test.goal_view(501, 4, '2027-01-18 12:00-06') -> 'widgets';
  assert (widgets -> 'combined_attainment' ->> 'eligible')::integer = 4;
end;
$$;

-- A departed member leaves the open population; their work stays, unnamed (Q7).
select test.leave_at(test.id(10), 2, '2027-01-15 14:00-06');

do $$
declare
  view jsonb;
  widgets jsonb;
begin
  view := test.goal_view(501, 1, '2027-01-15 15:00-06');
  widgets := view -> 'widgets';
  assert (widgets -> 'combined_attainment' ->> 'eligible')::integer = 2;
  assert (widgets -> 'combined_attainment' ->> 'total')::numeric = 17;
  assert (widgets -> 'contribution_breakdown' -> 'former' ->> 'amount')::numeric = 4;
  assert (view -> 'collective' ->> 'total')::numeric = 17;
  assert jsonb_array_length(widgets -> 'contribution_breakdown' -> 'members') = 3;
end;
$$;

-- Personalized targets resolve per member; measurements are never summed.
select test.goal_at(503, 10, 1, '2027-01-18 08:00-06',
  '{"name":"Pages","method":"add","rhythm":"weekly","unit":"pages","target":100,"personalized":true,"widgets":["combined_attainment"]}');
select test.goal_at(504, 10, 1, '2027-01-18 08:00-06',
  '{"name":"Balance","method":"update","rhythm":"weekly","unit":"dollars","target":500,"direction":"increase","widgets":["members_meeting_targets"]}');
select test.goal_at(505, 10, 1, '2027-01-18 08:00-06',
  '{"name":"Days","method":"complete","rhythm":"daily","widgets":["completion_calendar","accomplishments_group"]}');

do $$
declare
  widgets jsonb;
begin
  perform test.sign_in(test.id(3));
  perform private.set_my_goal_target_at(test.id(503), 40, '2027-01-19 09:00-06');
  perform test.record_at(503, 3, '2027-01-19 12:00-06', 'add', 60);
  perform test.record_at(503, 1, '2027-01-19 12:00-06', 'add', 50);
  widgets := test.goal_view(503, 1, '2027-01-19 13:00-06') -> 'widgets';
  -- Members 1 and 3 were there when the week opened; member 4 too.
  assert (widgets -> 'combined_attainment' ->> 'denominator')::numeric = 240, widgets::text;
  assert (widgets -> 'combined_attainment' ->> 'numerator')::numeric = 90;
  assert (widgets -> 'combined_attainment' ->> 'total')::numeric = 110;

  perform test.record_at(504, 1, '2027-01-19 12:00-06', 'update', 600);
  perform test.record_at(504, 3, '2027-01-19 12:00-06', 'update', 450);
  widgets := test.goal_view(504, 1, '2027-01-19 13:00-06') -> 'widgets';
  assert (widgets -> 'members_meeting_targets' ->> 'met')::integer = 1;
  assert jsonb_path_query_array(widgets, '$.members_meeting_targets.members[*].actual') = '[600, 450, null]';
  assert not widgets::text like '%1050%';

  perform test.record_at(505, 1, '2027-01-19 12:00-06', 'complete');
  perform test.record_at(505, 1, '2027-01-20 12:00-06', 'complete');
  perform test.record_at(505, 3, '2027-01-20 12:00-06', 'complete');
  widgets := test.goal_view(505, 1, '2027-01-20 13:00-06') -> 'widgets';
  assert widgets -> 'completion_calendar' -> 'dates' = '["2027-01-19","2027-01-20"]';
  assert (widgets -> 'accomplishments_group' ->> 'total')::numeric = 3, 'member-days';
end;
$$;

rollback;
