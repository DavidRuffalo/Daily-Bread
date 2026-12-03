-- History reads for the redesigned frontend (TD-04 section 10): member ids for
-- shared history, the goal item beside its history, archived goals, and past
-- check-in periods. Read-only: no table, policy or write function changes.
begin;

-- An archived goal keeps the members its final period ended with, even when one
-- leaves before that period would have closed.
create or replace function private.goal_population(
  g public.goals, opens_at timestamptz, closes_at timestamptz, t timestamptz
)
returns table (user_id uuid)
language sql stable set search_path = ''
as $$
  -- A one-time window expects current members while it is open, and keeps the
  -- members it ended with once its deadline or archiving has passed.
  with w as (select least(closes_at, g.archived_at) as ended_at)
  select m.user_id from public.group_members m cross join w
  where m.group_id = g.group_id and g.rhythm = 'one_time' and coalesce(t < w.ended_at, true)
  union all
  select distinct s.user_id from public.group_membership_spans s cross join w
  where s.group_id = g.group_id and g.rhythm = 'one_time' and w.ended_at <= t
    and s.joined_at < w.ended_at and (s.left_at is null or s.left_at >= w.ended_at)
  union all
  select e.user_id from w
  cross join lateral private.eligible_members(g.group_id, opens_at, w.ended_at) e
  where g.rhythm <> 'one_time';
$$;

-- Goal items now identify a personal goal's creator.
alter function private.goal_view(public.goals, public.groups, uuid, timestamptz)
  rename to goal_view_without_member_id;

create function private.goal_view(
  g public.goals, grp public.groups, viewer_id uuid, t timestamptz
)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  item jsonb := private.goal_view_without_member_id(g, grp, viewer_id, t);
begin
  if g.scope = 'personal' then
    item := jsonb_set(item, '{creator,member_id}', to_jsonb(g.owner_user_id));
  end if;
  return item;
end;
$$;

-- Goal history now carries the goal itself and who else can be chosen.
alter function private.get_goal_history_at(uuid, date, date, uuid, timestamptz)
  rename to goal_history_without_header_at;

create function private.get_goal_history_at(
  target_goal_id uuid, from_date date, to_date date, member_id uuid,
  at_time timestamptz default null
)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  viewer_id uuid := auth.uid();
  t timestamptz := coalesce(at_time, clock_timestamp());
  g public.goals;
  grp public.groups;
  history jsonb;
  item jsonb;
begin
  select * into g from public.goals x where x.id = target_goal_id;
  select * into grp from public.groups x where x.id = g.group_id;
  -- Authorizes the caller. An archived goal's default range ends when it did.
  history := private.goal_history_without_header_at(
    target_goal_id, from_date,
    coalesce(to_date, private.local_date_of(g.archived_at, grp.time_zone)),
    member_id, t);

  -- An archived goal is described as it stood when it was archived.
  item := private.goal_view(g, grp, viewer_id, least(t, g.archived_at));
  if g.archived_at is not null then
    if jsonb_typeof(item -> 'me') = 'object' and g.rhythm is not null then
      item := jsonb_set(item, '{me,pending_target}', 'null');
    end if;
    if jsonb_typeof(item -> 'collective') = 'object' then
      item := jsonb_set(item, '{collective,pending_target}', 'null');
    end if;
    -- No personal result for someone who arrived after it ended.
    if g.scope = 'shared' and not exists (
      select 1 from public.group_membership_spans s
      where s.group_id = g.group_id and s.user_id = viewer_id and s.joined_at < g.archived_at
    ) then
      item := jsonb_set(item, '{me}', 'null');
    end if;
  end if;

  return history || jsonb_build_object(
    'goal', item,
    'members', case when g.scope = 'shared' then (
      select jsonb_agg(jsonb_build_object(
        'member_id', d.user_id, 'display_name', d.display_name,
        'is_you', d.user_id = viewer_id
      ) order by d.roster_position)
      from private.group_directory(g.group_id) d
    ) end
  );
end;
$$;

-- Archived goals, newest first. As on the group page, a personal goal is listed
-- only while its creator is a member.
create function private.list_archived_goals_for(target_group_id uuid)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  viewer_id uuid := auth.uid();
begin
  if not exists (select 1 from public.group_members m
    where m.group_id = target_group_id and m.user_id = viewer_id) then
    raise exception 'You must belong to this group to view its goals.' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'kind', g.kind, 'scope', g.scope, 'name', g.name, 'method', g.method,
      'participation', g.participation, 'rhythm', g.rhythm,
      'collective_rhythm', g.collective_rhythm, 'unit', g.unit, 'direction', g.direction,
      'deadline_date', g.deadline_date, 'activated_at', g.activated_at,
      'archived_at', g.archived_at, 'achieved_at', g.achieved_at,
      'source', (select jsonb_build_object('id', s.id, 'name', s.name)
        from public.goals s where s.id = g.source_goal_id),
      'creator', case when g.scope = 'personal' then jsonb_build_object(
        'member_id', g.owner_user_id, 'display_name', d.display_name,
        'is_you', g.owner_user_id = viewer_id) end
    ) order by g.archived_at desc, g.id), '[]'::jsonb)
    from public.goals g
    left join private.group_directory(target_group_id) d on d.user_id = g.owner_user_id
    where g.group_id = target_group_id and g.archived_at is not null
      and (g.scope = 'shared' or d.user_id is not null)
  );
end;
$$;

-- Every expected check-in period that touches a local date range: the viewer's
-- outcome and the group's, evaluated by the same rules as streaks.
create function private.get_check_in_history_at(
  target_group_id uuid, from_date date, to_date date, at_time timestamptz default null
)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  viewer_id uuid := auth.uid();
  t timestamptz := coalesce(at_time, clock_timestamp());
  zone text;
  first_date date;
  range_from date;
  range_to date;
begin
  if not exists (select 1 from public.group_members m
    where m.group_id = target_group_id and m.user_id = viewer_id) then
    raise exception 'You must belong to this group to view its check-ins.' using errcode = '42501';
  end if;
  select g.time_zone into strict zone from public.groups g where g.id = target_group_id;
  select private.local_date_of(min(v.effective_from), zone) into first_date
  from public.group_check_in_versions v where v.group_id = target_group_id;

  range_to := coalesce(to_date, private.local_date_of(t, zone));
  range_from := coalesce(from_date, range_to - 89);
  if range_from > range_to or range_to - range_from > 1100 then
    raise exception 'Choose a shorter date range.' using errcode = '22023', detail = 'invalid_range';
  end if;

  return jsonb_build_object(
    'from', range_from,
    'to', range_to,
    'first_date', first_date,
    'periods', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'period_date', p.period_date, 'opens_at', p.opens_at, 'closes_at', p.closes_at,
        'partial', p.partial,
        'credited', exists (
          select 1 from public.check_in_credits c
          where c.group_id = target_group_id and c.user_id = viewer_id
            and c.period_date = p.period_date),
        'outcome', mine.outcome,
        'group', jsonb_build_object(
          'outcome', theirs.outcome, 'provisional', theirs.provisional,
          'eligible', theirs.eligible, 'required', theirs.required, 'actual', theirs.actual)
      ) order by p.opens_at), '[]'::jsonb)
      from private.check_in_periods_until(target_group_id, t) p
      join private.personal_check_in_outcomes(target_group_id, viewer_id, t) mine
        on mine.period_date = p.period_date
      join private.group_check_in_outcomes(target_group_id, t) theirs
        on theirs.period_date = p.period_date
      where p.opens_at < private.local_day_start(range_to + 1, zone)
        and p.closes_at > private.local_day_start(range_from, zone)
    )
  );
end;
$$;

create function public.list_archived_goals(group_id uuid)
returns jsonb
language sql stable security definer set search_path = '' set timezone = 'UTC'
as $$ select private.list_archived_goals_for($1) $$;

create function public.get_check_in_history(
  group_id uuid, from_date date default null, to_date date default null
)
returns jsonb
language sql stable security definer set search_path = '' set timezone = 'UTC'
as $$ select private.get_check_in_history_at($1, $2, $3) $$;

-- Grants ---------------------------------------------------------------------------

do $$
declare
  signature regprocedure;
begin
  foreach signature in array array[
    'private.goal_view(public.goals, public.groups, uuid, timestamptz)',
    'private.get_goal_history_at(uuid, date, date, uuid, timestamptz)',
    'private.list_archived_goals_for(uuid)',
    'private.get_check_in_history_at(uuid, date, date, timestamptz)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
  end loop;

  foreach signature in array array[
    'public.list_archived_goals(uuid)',
    'public.get_check_in_history(uuid, date, date)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end;
$$;

commit;
