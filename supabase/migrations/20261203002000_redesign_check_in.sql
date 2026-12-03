begin;

-- Redesign M3: versioned check-in settings, credits, and check-in outcomes.
-- Design: TD-01 sections 4.3, 4.4, 8.1 and TD-02 sections 3 to 5, 8 and 9.
-- Legacy check_ins rows and the legacy RPCs are unchanged.

create table public.group_check_in_versions (
  group_id uuid not null references public.groups(id) on delete cascade,
  version integer not null check (version > 0),
  effective_from timestamptz not null, -- a boundary of this version's schedule
  activated_at timestamptz not null,   -- when the expectation actually began
  schedule text not null check (schedule in ('daily', 'weekly', 'weekdays')),
  weekday_mask smallint check (weekday_mask between 1 and 127), -- bit 0 is Monday
  mode text not null check (mode in ('quick', 'guided')),
  group_threshold smallint not null default 100 check (group_threshold between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, version),
  unique (group_id, effective_from),
  check ((schedule = 'weekdays') = (weekday_mask is not null)),
  check (activated_at >= effective_from)
);

-- The primary key is the guarantee of one credit per member and period.
create table public.check_in_credits (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  period_date date not null,
  version integer not null,
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  source text not null
    check (source in ('check_in', 'check_in_answer', 'goal_activity', 'post', 'reply')),
  source_id uuid not null,
  credited_at timestamptz not null,
  primary key (group_id, user_id, period_date),
  foreign key (group_id, version) references public.group_check_in_versions (group_id, version),
  check (opens_at < closes_at)
);

create index check_in_credits_period_idx on public.check_in_credits (group_id, period_date);
create index check_in_credits_user_idx on public.check_in_credits (user_id);

alter table public.group_check_in_versions enable row level security;
alter table public.check_in_credits enable row level security;
revoke all on public.group_check_in_versions, public.check_in_credits
  from public, anon, authenticated;

-- Groups created by any path start as daily, quick, at 100 percent.
create function private.create_default_check_in_version()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  activated timestamptz := now();
begin
  insert into public.group_check_in_versions (
    group_id, version, effective_from, activated_at, schedule, mode, created_by
  ) values (
    new.id, 1,
    private.local_day_start(private.local_date_of(activated, new.time_zone), new.time_zone),
    activated, 'daily', 'quick', new.created_by
  );
  return null;
end;
$$;

revoke all on function private.create_default_check_in_version() from public, anon, authenticated;

create trigger create_default_check_in_version after insert on public.groups
  for each row execute function private.create_default_check_in_version();

-- Map existing groups (TD-01 section 8.1). The period containing this migration
-- is partial, so nobody inherits an obligation from before the cutover.
insert into public.group_check_in_versions (
  group_id, version, effective_from, activated_at, schedule, mode
)
select g.id, 1, p.opens_at, now(), mapped.schedule,
  case when g.check_in_prompt = 'Share how you are doing with your goals.'
    then 'quick' else 'guided' end
from public.groups g
left join public.group_weekly_check_in_schedules s on s.group_id = g.id
cross join lateral (
  select case
    when s.starts_at is not null and (s.pauses_at is null or s.pauses_at > now()) then 'weekly'
    else 'daily'
  end as schedule
) mapped
cross join lateral private.timeline_period_at(mapped.schedule, null, null, g.time_zone, now()) p;

-- The version in force at instant t.
create function private.check_in_version_at(target_group_id uuid, t timestamptz)
returns public.group_check_in_versions
language sql stable set search_path = ''
as $$
  select v.* from public.group_check_in_versions v
  where v.group_id = target_group_id and v.effective_from <= t
  order by v.effective_from desc
  limit 1;
$$;

-- The expected check-in period open at instant t, if any.
create function private.check_in_period_at(target_group_id uuid, t timestamptz)
returns table (
  version integer, period_date date, opens_at timestamptz, closes_at timestamptz,
  partial boolean, schedule text, mode text, group_threshold smallint
)
language sql stable set search_path = ''
as $$
  select v.version, p.period_date, p.opens_at, p.closes_at,
    v.activated_at > p.opens_at, v.schedule, v.mode, v.group_threshold
  from private.check_in_version_at(target_group_id, t) v
  join public.groups g on g.id = v.group_id
  cross join lateral private.timeline_period_at(v.schedule, null, v.weekday_mask, g.time_zone, t) p
  where v.activated_at <= t;
$$;

-- Expected periods that include a local date in [from_date, to_date]. Each
-- version contributes the periods that open before its successor takes over.
create function private.check_in_periods(target_group_id uuid, from_date date, to_date date)
returns table (
  version integer, period_date date, opens_at timestamptz, closes_at timestamptz,
  partial boolean, group_threshold smallint
)
language sql stable set search_path = ''
as $$
  with versions as (
    select v.*, g.time_zone,
      lead(v.effective_from) over (order by v.effective_from) as next_effective_from
    from public.group_check_in_versions v
    join public.groups g on g.id = v.group_id
    where v.group_id = target_group_id
  )
  select v.version, p.period_date, p.opens_at, p.closes_at,
    v.activated_at > p.opens_at, v.group_threshold
  from versions v
  cross join lateral private.timeline_periods(
    v.schedule, null, v.weekday_mask, v.time_zone,
    greatest(from_date, private.local_date_of(v.effective_from, v.time_zone)),
    least(to_date, coalesce(private.local_date_of(v.next_effective_from, v.time_zone), to_date))
  ) p
  where p.opens_at >= v.effective_from
    and (v.next_effective_from is null or p.opens_at < v.next_effective_from)
  order by p.opens_at;
$$;

-- Every expected period that has opened by at_time.
create function private.check_in_periods_until(target_group_id uuid, at_time timestamptz)
returns table (
  version integer, period_date date, opens_at timestamptz, closes_at timestamptz,
  partial boolean, group_threshold smallint
)
language sql stable set search_path = ''
as $$
  select p.*
  from public.groups g
  cross join lateral (
    select min(v.effective_from) as first_from
    from public.group_check_in_versions v where v.group_id = g.id
  ) f
  cross join lateral private.check_in_periods(
    g.id,
    private.local_date_of(f.first_from, g.time_zone),
    private.local_date_of(at_time, g.time_zone)
  ) p
  where g.id = target_group_id and p.opens_at <= at_time;
$$;

-- Grants at most one credit for the period open at t. Returns whether this
-- call created it. Guided groups credit only a check-in answer.
create function private.grant_credit(
  target_group_id uuid, target_user_id uuid, credit_source text, credit_source_id uuid,
  t timestamptz
)
returns boolean
language plpgsql set search_path = ''
as $$
declare
  period record;
begin
  select * into period from private.check_in_period_at(target_group_id, t);
  if not found then
    return false;
  end if;
  if period.mode = 'guided' and credit_source <> 'check_in_answer' then
    return false;
  end if;
  insert into public.check_in_credits (
    group_id, user_id, period_date, version, opens_at, closes_at, source, source_id, credited_at
  ) values (
    target_group_id, target_user_id, period.period_date, period.version,
    period.opens_at, period.closes_at, credit_source, credit_source_id, t
  )
  on conflict (group_id, user_id, period_date) do nothing;
  return found;
end;
$$;

-- A member is in a period's population when one membership covers all of it,
-- or, while it is open, has covered it since it opened.
create function private.eligible_members(
  target_group_id uuid, opens_at timestamptz, closes_at timestamptz
)
returns table (user_id uuid)
language sql stable set search_path = ''
as $$
  select distinct s.user_id
  from public.group_membership_spans s
  where s.group_id = target_group_id and s.joined_at <= eligible_members.opens_at
    and (s.left_at is null or s.left_at >= eligible_members.closes_at);
$$;

create function private.personal_check_in_outcomes(
  target_group_id uuid, target_user_id uuid, at_time timestamptz
)
returns table (period_date date, outcome text)
language sql stable set search_path = ''
as $$
  select p.period_date,
    case
      when not (m.full_period or m.joined_during) then 'neutral'
      when exists (
        select 1 from public.check_in_credits c
        where c.group_id = target_group_id and c.user_id = target_user_id
          and c.period_date = p.period_date
      ) then 'success'
      when p.partial or not m.full_period then 'neutral'
      when p.closes_at > at_time then 'pending'
      else 'fail'
    end
  from private.check_in_periods_until(target_group_id, at_time) p
  cross join lateral (
    select
      coalesce(bool_or(s.joined_at <= p.opens_at
        and (s.left_at is null or s.left_at >= p.closes_at)), false) as full_period,
      coalesce(bool_or(s.joined_at > p.opens_at and s.joined_at < p.closes_at
        and (s.left_at is null or s.left_at >= p.closes_at)), false) as joined_during
    from public.group_membership_spans s
    where s.group_id = target_group_id and s.user_id = target_user_id
  ) m
  order by p.opens_at;
$$;

create function private.group_check_in_outcomes(target_group_id uuid, at_time timestamptz)
returns table (
  period_date date, outcome text, provisional boolean,
  eligible integer, required integer, actual integer
)
language sql stable set search_path = ''
as $$
  select p.period_date,
    case
      when n.eligible = 0 then 'neutral'
      when n.actual >= n.required then 'success'
      when p.partial then 'neutral'
      when p.closes_at > at_time then 'pending'
      else 'fail'
    end,
    n.eligible > 0 and n.actual >= n.required and p.closes_at > at_time,
    n.eligible, n.required, n.actual
  from private.check_in_periods_until(target_group_id, at_time) p
  cross join lateral (
    select count(*)::integer as eligible,
      ceil(count(*) * p.group_threshold / 100.0)::integer as required,
      count(c.user_id)::integer as actual
    from private.eligible_members(target_group_id, p.opens_at, p.closes_at) e
    left join public.check_in_credits c on c.group_id = target_group_id
      and c.user_id = e.user_id and c.period_date = p.period_date
  ) n
  order by p.opens_at;
$$;

-- Outcomes in period order. Only a failure ends a run; neutral and pending
-- periods neither extend nor break it.
create function private.streak_summary(outcomes text[])
returns table (current_streak integer, longest_streak integer)
language sql immutable set search_path = ''
as $$
  with runs as (
    select u.outcome,
      count(*) filter (where u.outcome = 'fail') over (order by u.n) as run_id
    from unnest(outcomes) with ordinality as u(outcome, n)
  ), totals as (
    select run_id, count(*) filter (where outcome = 'success') as successes
    from runs group by run_id
  )
  select
    coalesce((select successes from totals order by run_id desc limit 1), 0)::integer,
    coalesce((select max(successes) from totals), 0)::integer;
$$;

revoke all on function private.check_in_version_at(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.check_in_period_at(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.check_in_periods(uuid, date, date) from public, anon, authenticated;
revoke all on function private.check_in_periods_until(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.grant_credit(uuid, uuid, text, uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function private.eligible_members(uuid, timestamptz, timestamptz)
  from public, anon, authenticated;
revoke all on function private.personal_check_in_outcomes(uuid, uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function private.group_check_in_outcomes(uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function private.streak_summary(text[]) from public, anon, authenticated;

commit;
