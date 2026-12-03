-- Closed periods never change through any permitted mutation (TD-02 section 8.4).
-- 2027-01-04 is a Monday; Chicago is UTC-6. "Now" for the mutations is the 9th.
begin;
select test.users(1, 2, 3, 4, 5);
select test.group_at(10, 1, '2027-01-04 09:00-06', '{"check_in":{"group_threshold":75}}');
select test.join_at(test.id(10), m, '2027-01-04 10:00-06') from unnest(array[2, 3, 4]) m;

select test.sign_in(test.id(m)), private.check_in_at(test.id(10), gen_random_uuid(), d.day::date,
  null, null, (d.day::date + time '12:00') at time zone 'America/Chicago')
from generate_series(date '2027-01-05', date '2027-01-08', interval '1 day') d(day)
cross join unnest(array[1, 2, 3, 4]) m
where not (m = 4 and d.day::date = date '2027-01-06')
  and not (m in (3, 4) and d.day::date = date '2027-01-07');

-- Outcomes of every period that had closed by the 9th, as seen much later.
create function pg_temp.closed_history() returns jsonb
language sql
as $$
  select jsonb_build_object(
    'group', (select jsonb_agg(to_jsonb(o) order by o.period_date)
      from private.group_check_in_outcomes(test.id(10), '2027-02-01 12:00-06') o
      where o.period_date < '2027-01-09'),
    'personal', (select jsonb_agg(jsonb_build_array(m, o.period_date, o.outcome) order by m, o.period_date)
      from unnest(array[1, 2, 3, 4]) m
      cross join lateral private.personal_check_in_outcomes(test.id(10), test.id(m), '2027-02-01 12:00-06') o
      where o.period_date < '2027-01-09'),
    'credits', (select count(*) from public.check_in_credits
      where group_id = test.id(10) and period_date < '2027-01-09'))
$$;

create temp table snapshot as select pg_temp.closed_history() as history;

do $$
declare
  config jsonb;
begin
  assert (select jsonb_path_query_array(history, '$.group[*].outcome')
    = '["neutral","success","success","fail","success"]' from snapshot),
    (select history::text from snapshot);

  perform test.sign_in(test.id(1));
  perform private.check_in_at(test.id(10), test.id(100), '2027-01-09', null, null, '2027-01-09 08:00-06');
  perform private.create_post_at(test.id(10), test.id(101), 'Today', null, '2027-01-09 08:05-06');
  perform private.set_reaction_at(test.id(101), 'encourage', true);
  perform private.pin_post_at(test.id(101), '2027-01-09 08:10-06');
  config := private.update_group_settings_at(test.id(10), 1,
    '{"name":"Renamed","personal_goals_allowed":true,"check_in":{"schedule":"weekly","mode":"guided","question":"Changed?","group_threshold":10,"widgets":[]}}',
    '2027-01-09 09:00-06');
  assert pg_temp.closed_history() = (select history from snapshot), 'after a pending change';
  perform private.update_group_settings_at(test.id(10), 2,
    '{"check_in":{"schedule":"weekdays","weekday_mask":4,"group_threshold":100}}', '2027-01-09 10:00-06');
  perform private.update_group_settings_at(test.id(10), 3,
    '{"check_in":{"question":"Changed again?"}}', '2027-01-12 10:00-06');
  assert pg_temp.closed_history() = (select history from snapshot), 'after replacing it';

  perform test.join_at(test.id(10), 5, '2027-01-09 11:00-06');
  perform test.leave_at(test.id(10), 2, '2027-01-09 11:05-06');
  perform test.leave_at(test.id(10), 4, '2027-01-09 11:10-06');
  perform test.join_at(test.id(10), 4, '2027-01-09 11:15-06');
  update public.profiles set display_name = 'New name' where id = test.id(1);
end;
$$;

-- The old application writes only legacy tables, which the engine never reads.
set local role authenticated;
select test.sign_in(test.id(1));
select public.submit_check_in(test.id(10), test.id(102), 'on_track', 'Old client');
select public.set_check_in_prompt(test.id(10), 'Old client question');
select public.rename_group(test.id(10), 'Old client name', 'Renamed');
select public.set_weekly_check_in_schedule(test.id(10), 'enable', null, 'UTC');
reset role;

do $$
begin
  assert pg_temp.closed_history() = (select history from snapshot),
    'closed history changed: ' || pg_temp.closed_history()::text;
end;
$$;

rollback;
