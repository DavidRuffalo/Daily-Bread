begin;

-- Redesign M2: calendar periods in a named time zone.
-- Design: docs/redesign/technical-designs/TD-02 sections 2 and 3.
-- The existing weekly check-in functions are unchanged.

-- First instant of local date d.
create function private.local_day_start(d date, zone text)
returns timestamptz
language sql stable strict set search_path = ''
as $$
  select (d::timestamp) at time zone zone;
$$;

-- The local date whose [day start, next day start) contains t. The guard covers
-- zones whose clocks reach a date before its resolved midnight.
create function private.local_date_of(t timestamptz, zone text)
returns date
language sql stable strict set search_path = ''
as $$
  select case
    when t < private.local_day_start((t at time zone zone)::date, zone)
      then (t at time zone zone)::date - 1
    else (t at time zone zone)::date
  end;
$$;

-- The period of a recurring rhythm that contains local date d.
-- No row: a date before a 30-day anchor, or an unselected weekday.
-- weekday_mask bit 0 is Monday and bit 6 is Sunday.
create function private.period_for_date(
  rhythm text, anchor date, weekday_mask integer, d date
)
returns table (period_date date, end_date date)
language plpgsql immutable set search_path = ''
as $$
begin
  if rhythm = 'daily' then
    return query select d, d + 1;
  elsif rhythm = 'weekly' then
    return query select d - (extract(isodow from d)::integer - 1),
      d - (extract(isodow from d)::integer - 1) + 7;
  elsif rhythm = 'weekdays' then
    if (weekday_mask & (1 << (extract(isodow from d)::integer - 1))) <> 0 then
      return query select d, d + 1;
    end if;
  elsif rhythm = 'every_30_days' then
    if d >= anchor then
      return query select anchor + ((d - anchor) / 30) * 30,
        anchor + ((d - anchor) / 30) * 30 + 30;
    end if;
  else
    raise exception 'Unknown recurring rhythm: %', rhythm using errcode = '22023';
  end if;
end;
$$;

create function private.timeline_period_at(
  rhythm text, anchor date, weekday_mask integer, zone text, t timestamptz
)
returns table (period_date date, opens_at timestamptz, closes_at timestamptz)
language sql stable set search_path = ''
as $$
  select p.period_date,
    private.local_day_start(p.period_date, zone),
    private.local_day_start(p.end_date, zone)
  from private.period_for_date(rhythm, anchor, weekday_mask, private.local_date_of(t, zone)) p;
$$;

-- Every period that includes at least one local date in [from_date, to_date].
create function private.timeline_periods(
  rhythm text, anchor date, weekday_mask integer, zone text, from_date date, to_date date
)
returns table (period_date date, opens_at timestamptz, closes_at timestamptz)
language sql stable set search_path = ''
as $$
  select distinct p.period_date,
    private.local_day_start(p.period_date, zone),
    private.local_day_start(p.end_date, zone)
  from generate_series(0, to_date - from_date) as step(n)
  cross join lateral private.period_for_date(rhythm, anchor, weekday_mask, from_date + step.n) p
  order by p.period_date;
$$;

-- A one-time window closes at the earlier of the day after its deadline and its
-- achievement. It stays open-ended when neither exists.
create function private.one_time_window(
  activated_at timestamptz, deadline_date date, achieved_at timestamptz, zone text
)
returns table (opens_at timestamptz, closes_at timestamptz)
language sql stable set search_path = ''
as $$
  select activated_at,
    least(private.local_day_start(deadline_date + 1, zone), achieved_at);
$$;

-- The first start of a check-in boundary at or after t: any local midnight for
-- daily and selected weekdays, a local Monday midnight for weekly.
create function private.next_check_in_boundary(schedule text, zone text, t timestamptz)
returns timestamptz
language plpgsql stable set search_path = ''
as $$
declare
  d date := private.local_date_of(t, zone);
begin
  if t > private.local_day_start(d, zone) then
    d := d + 1;
  end if;
  if schedule = 'weekly' then
    d := d + ((8 - extract(isodow from d)::integer) % 7);
  end if;
  return private.local_day_start(d, zone);
end;
$$;

revoke all on function private.local_day_start(date, text) from public, anon, authenticated;
revoke all on function private.local_date_of(timestamptz, text) from public, anon, authenticated;
revoke all on function private.period_for_date(text, date, integer, date) from public, anon, authenticated;
revoke all on function private.timeline_period_at(text, date, integer, text, timestamptz)
  from public, anon, authenticated;
revoke all on function private.timeline_periods(text, date, integer, text, date, date)
  from public, anon, authenticated;
revoke all on function private.one_time_window(timestamptz, date, timestamptz, text)
  from public, anon, authenticated;
revoke all on function private.next_check_in_boundary(text, text, timestamptz)
  from public, anon, authenticated;

commit;
