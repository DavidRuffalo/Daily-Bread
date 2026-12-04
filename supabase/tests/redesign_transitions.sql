-- When configuration changes take effect (H7; TD-02 sections 3 and 10).
-- 2027-01-04 is a Monday; Chicago is UTC-6.
begin;
select test.users(1);
select test.group_at(10, 1, '2027-01-04 15:00-06');
select test.group_at(20, 1, '2027-01-07 15:00-06', '{"check_in":{"schedule":"weekly"}}');
-- Weekdays group (Monday, Wednesday, Friday) created on a Tuesday.
select test.group_at(30, 1, '2027-01-05 15:00-06',
  '{"check_in":{"schedule":"weekdays","weekday_mask":21}}');

create function pg_temp.save(fixture integer, patch jsonb, t timestamptz) returns jsonb
language sql
as $$
  select private.update_group_settings_at(
    test.id(fixture), (select config_revision from public.groups where id = test.id(fixture)),
    patch, t)
$$;

do $$
begin
  perform test.sign_in(test.id(1));
  -- Creation never creates a retroactive obligation.
  assert (select partial from private.check_in_period_at(test.id(10), '2027-01-04 16:00-06'));
  assert (select not partial from private.check_in_period_at(test.id(10), '2027-01-05 00:00-06'));
  assert (select outcome = 'neutral'
    from private.personal_check_in_outcomes(test.id(10), test.id(1), '2027-01-06 12:00-06')
    where period_date = '2027-01-04');
  assert (select partial and period_date = '2027-01-04' and closes_at = '2027-01-11 00:00-06'
    from private.check_in_period_at(test.id(20), '2027-01-07 16:00-06')), 'a partial first week';
  assert (select outcome = 'neutral'
    from private.personal_check_in_outcomes(test.id(20), test.id(1), '2027-01-12 12:00-06')
    where period_date = '2027-01-04');
  assert not exists (select 1 from private.check_in_period_at(test.id(30), '2027-01-05 16:00-06'));
  assert (select not partial from private.check_in_period_at(test.id(30), '2027-01-06 12:00-06')),
    'the first selected day after creation is a full period';
end;
$$;

do $$
declare
  config jsonb;
  periods text[];
begin
  -- Daily to weekly on Wednesday: daily continues until Monday.
  config := pg_temp.save(10, '{"check_in":{"schedule":"weekly"}}', '2027-01-06 12:00-06');
  assert config -> 'check_in' -> 'current' ->> 'schedule' = 'daily';
  assert config -> 'check_in' -> 'pending' ->> 'schedule' = 'weekly';
  assert (config -> 'check_in' -> 'pending' ->> 'effective_from')::timestamptz = '2027-01-11 00:00-06';
  select array_agg(period_date::text order by period_date) into periods
  from private.check_in_periods(test.id(10), '2027-01-09', '2027-01-20');
  assert periods = array['2027-01-09', '2027-01-10', '2027-01-11', '2027-01-18'], periods::text;
  assert private.get_group_page_at(test.id(10), '2027-01-06 13:00-06')
    -> 'check_in' -> 'pending_change' ->> 'schedule' = 'weekly';
  -- An announced change is not partial when it starts.
  assert (select schedule = 'weekly' and not partial
    from private.check_in_period_at(test.id(10), '2027-01-11 09:00-06'));

  -- Weekly to daily: the current week stays expected.
  config := pg_temp.save(10, '{"check_in":{"schedule":"daily"}}', '2027-01-13 12:00-06');
  assert (config -> 'check_in' -> 'pending' ->> 'effective_from')::timestamptz = '2027-01-18 00:00-06';
  -- Saving again replaces the pending change; returning to current removes it.
  config := pg_temp.save(10, '{"check_in":{"schedule":"weekdays","weekday_mask":1}}', '2027-01-14 12:00-06');
  assert config -> 'check_in' -> 'pending' ->> 'schedule' = 'weekdays';
  assert (config -> 'check_in' -> 'pending' ->> 'effective_from')::timestamptz = '2027-01-18 00:00-06';
  assert (select count(*) = 3 from public.group_check_in_versions where group_id = test.id(10));
  config := pg_temp.save(10, '{"check_in":{"schedule":"weekly"}}', '2027-01-15 12:00-06');
  assert config -> 'check_in' ->> 'pending' is null;
  assert (select count(*) = 2 from public.group_check_in_versions where group_id = test.id(10));

  -- A change on Sunday from daily to weekly starts the next day.
  perform test.group_at(40, 1, '2027-01-04 15:00-06');
  config := pg_temp.save(40, '{"check_in":{"schedule":"weekly"}}', '2027-01-10 12:00-06');
  assert (config -> 'check_in' -> 'pending' ->> 'effective_from')::timestamptz = '2027-01-11 00:00-06';

  -- On an unselected day there is no open period to finish.
  config := pg_temp.save(30, '{"check_in":{"schedule":"daily"}}', '2027-01-07 12:00-06');
  assert (config -> 'check_in' -> 'pending' ->> 'effective_from')::timestamptz = '2027-01-08 00:00-06';
  assert config -> 'check_in' -> 'pending' ->> 'weekday_mask' is null;
end;
$$;

do $$
declare
  config jsonb;
begin
  perform test.group_at(50, 1, '2027-01-04 15:00-06');
  -- Mode and threshold wait for the next period; the question does not.
  config := pg_temp.save(50,
    '{"check_in":{"mode":"guided","question":"First?","group_threshold":60}}', '2027-01-05 12:00-06');
  assert config -> 'check_in' ->> 'question' = 'First?';
  assert config -> 'check_in' -> 'current' ->> 'mode' = 'quick';
  assert (config -> 'check_in' -> 'pending' ->> 'group_threshold')::integer = 60;
  perform private.check_in_at(test.id(50), test.id(500), '2027-01-05', null, null, '2027-01-05 13:00-06');
  perform test.fails(
    $q$select private.check_in_at(test.id(50), test.id(501), '2027-01-06', null, null, '2027-01-06 13:00-06')$q$,
    '22023', 'answer_required');

  config := pg_temp.save(50, '{"check_in":{"question":"Second?"}}', '2027-01-07 12:00-06');
  assert config -> 'check_in' ->> 'question' = 'Second?';
  assert (select count(*) = 2 from public.group_check_in_versions where group_id = test.id(50));
  perform private.check_in_at(test.id(50), test.id(502), '2027-01-07', 'An answer', 'Second?', '2027-01-07 13:00-06');

  config := pg_temp.save(50, '{"name":"New name","check_in":{"widgets":[]}}', '2027-01-07 14:00-06');
  assert config ->> 'name' = 'New name';
  assert (select count(*) = 2 from public.group_check_in_versions where group_id = test.id(50)),
    'identity and presentation changes are immediate';

  -- A threshold-only change starts at the next period of the same schedule.
  config := pg_temp.save(50, '{"check_in":{"group_threshold":80}}', '2027-01-08 12:00-06');
  assert (config -> 'check_in' -> 'current' ->> 'group_threshold')::integer = 60;
  assert (config -> 'check_in' -> 'pending' ->> 'effective_from')::timestamptz = '2027-01-09 00:00-06';
  assert (select group_threshold = 60
    from private.check_in_periods(test.id(50), '2027-01-08', '2027-01-08'));
  assert (select group_threshold = 80
    from private.check_in_periods(test.id(50), '2027-01-09', '2027-01-09'));
end;
$$;

rollback;
