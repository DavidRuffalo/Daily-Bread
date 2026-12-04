-- Period math (TD-02 sections 2, 3 and 10). Pure functions; no rows are written.
begin;

do $$
declare
  zone text;
  d date;
  t timestamptz;
  local_d date;
begin
  -- Days partition time, including zones that change clocks at midnight.
  foreach zone in array array[
    'America/Chicago', 'America/Asuncion', 'America/Havana', 'America/Santiago', 'UTC',
    'Pacific/Kiritimati', 'Asia/Kolkata'
  ] loop
    assert exists (select 1 from pg_catalog.pg_timezone_names where name = zone),
      'the time zone database lacks ' || zone;
    for d in select day::date from generate_series(
        date '2023-01-01', date '2026-12-31', interval '1 day') day loop
      assert private.local_day_start(d, zone) < private.local_day_start(d + 1, zone),
        format('empty or reversed day %s in %s', d, zone);
    end loop;
    -- Instants every 15 minutes around the clock changes of 2023 and 2026.
    for t in
      select instant from (values
        (date '2023-03-12'), (date '2023-03-26'), (date '2023-04-02'), (date '2023-09-03'),
        (date '2023-10-01'), (date '2023-11-05'), (date '2026-03-08'), (date '2026-11-01')
      ) change(day)
      cross join lateral generate_series(
        (change.day - 2)::timestamp at time zone 'UTC',
        (change.day + 3)::timestamp at time zone 'UTC', interval '15 minutes') instant
    loop
      local_d := private.local_date_of(t, zone);
      assert private.local_day_start(local_d, zone) <= t
        and t < private.local_day_start(local_d + 1, zone),
        format('%s is outside day %s in %s', t, local_d, zone);
    end loop;
  end loop;

  assert private.local_day_start(date '2026-03-09', 'America/Chicago')
    - private.local_day_start(date '2026-03-08', 'America/Chicago') = interval '23 hours';
  assert private.local_day_start(date '2026-11-02', 'America/Chicago')
    - private.local_day_start(date '2026-11-01', 'America/Chicago') = interval '25 hours';
end;
$$;

do $$
declare
  zone text;
  t timestamptz;
begin
  -- New weekly periods agree with the existing weekly check-in window.
  foreach zone in array array['America/Chicago', 'America/Havana', 'America/Santiago', 'UTC'] loop
    for t in select instant from generate_series(
        timestamptz '2026-02-20 00:00+00', timestamptz '2026-12-01 00:00+00',
        interval '5 hours 15 minutes') instant loop
      assert (
        select p.opens_at = w.opens_at and p.closes_at = w.closes_at
        from private.timeline_period_at('weekly', null, null, zone, t) p,
          private.weekly_check_in_window(t, zone) w
      ), format('weekly window differs at %s in %s', t, zone);
    end loop;
  end loop;
end;
$$;

do $$
declare
  chicago constant text := 'America/Chicago';
begin
  -- Weekly periods start on Monday; Sunday belongs to the week before.
  assert (select period_date = date '2027-01-04' and end_date = date '2027-01-11'
    from private.period_for_date('weekly', null, null, date '2027-01-10'));
  assert (select period_date = date '2027-01-11'
    from private.period_for_date('weekly', null, null, date '2027-01-11'));

  -- Monday, Wednesday, Friday is bits 0, 2 and 4.
  assert (select count(*) = 3 from private.timeline_periods(
    'weekdays', null, 21, chicago, date '2027-01-04', date '2027-01-10'));
  assert not exists (select 1 from private.period_for_date('weekdays', null, 21, date '2027-01-05'));
  assert exists (select 1 from private.period_for_date('weekdays', null, 64, date '2027-01-10')),
    'bit 6 is Sunday';

  -- Scenario 13: thirty-day cycles anchored on January 15.
  assert (select period_date = date '2027-01-15' and end_date = date '2027-02-14'
    from private.period_for_date('every_30_days', date '2027-01-15', null, date '2027-02-13'));
  assert (select period_date = date '2027-02-14' and end_date = date '2027-03-16'
    from private.period_for_date('every_30_days', date '2027-01-15', null, date '2027-02-14'));
  assert not exists (
    select 1 from private.period_for_date('every_30_days', date '2027-01-15', null, date '2027-01-14'));
  assert (select count(*) = 2 from private.timeline_periods(
    'every_30_days', date '2027-01-15', null, chicago, date '2027-01-20', date '2027-02-20'));

  -- Scenario 22: a date-only deadline closes at the next local midnight, and an
  -- earlier achievement closes the window first.
  assert (select closes_at = timestamptz '2027-03-15 05:00+00'
    from private.one_time_window(timestamptz '2027-01-01 12:00+00', date '2027-03-14', null, chicago));
  assert (select closes_at = timestamptz '2027-02-01 00:00+00' from private.one_time_window(
    timestamptz '2027-01-01 12:00+00', date '2027-03-14', timestamptz '2027-02-01 00:00+00', chicago));
  assert (select closes_at is null
    from private.one_time_window(timestamptz '2027-01-01 12:00+00', null, null, chicago));

  -- The next boundary at or after an instant (2027-01-06 is a Wednesday).
  assert private.next_check_in_boundary('daily', chicago, '2027-01-06 06:00+00')
    = '2027-01-06 06:00+00', 'midnight itself is a boundary';
  assert private.next_check_in_boundary('daily', chicago, '2027-01-06 06:00:01+00')
    = '2027-01-07 06:00+00';
  assert private.next_check_in_boundary('weekly', chicago, '2027-01-06 12:00+00')
    = '2027-01-11 06:00+00';
  assert private.next_check_in_boundary('weekly', chicago, '2027-01-11 06:00+00')
    = '2027-01-11 06:00+00';
end;
$$;

rollback;
