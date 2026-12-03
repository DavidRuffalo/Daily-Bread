begin;

-- Redesign M7: goal views, widgets, writes and reads, and the M5 functions that
-- now include goals. Design: TD-01 sections 6 and 7 and TD-02 sections 6 to 12.
--
-- Writes lock in this order: the caller's membership row, the groups row, then
-- goal rows in ascending id order. The clock is read after the last lock.

-- Group configuration with goals -------------------------------------------------

create function private.as_uuid(value text)
returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

-- Goals supplied at group creation: shared only, in display order, each with a
-- client id. A linked campaign must follow its source in the list.
create function private.normalize_creation_goals(raw jsonb, featured jsonb)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  errors jsonb := '[]';
  goals jsonb := '[]';
  item jsonb;
  item_index integer := 0;
  goal_id uuid;
  source jsonb;
  normalized jsonb;
  featured_id uuid;
begin
  if raw is not null and jsonb_typeof(raw) <> 'array' then
    errors := private.config_error('goals', 'invalid_type');
    raw := null;
  end if;

  for item in select value from jsonb_array_elements(coalesce(raw, '[]'::jsonb)) loop
    goal_id := private.as_uuid(item ->> 'id');
    if goal_id is null then
      errors := errors || private.config_error('goals.' || item_index || '.id', 'required');
    elsif exists (select 1 from jsonb_array_elements(goals) g where g ->> 'id' = goal_id::text) then
      errors := errors || private.config_error('goals.' || item_index || '.id', 'duplicate');
    end if;
    if item ->> 'scope' = 'personal' then
      errors := errors || private.config_error('goals.' || item_index || '.scope', 'incompatible');
    end if;
    select jsonb_build_object('method', g -> 'method', 'unit', g -> 'unit') into source
    from jsonb_array_elements(goals) g
    where g ->> 'id' = private.as_uuid(item ->> 'source_goal_id')::text
      and g ->> 'kind' = 'goal' and g ->> 'method' in ('complete', 'add');
    normalized := private.normalize_goal_definition(item, source);
    errors := errors || coalesce((
      select jsonb_agg(jsonb_build_object(
        'path', 'goals.' || item_index || case when e ->> 'path' = '' then '' else '.' || (e ->> 'path') end,
        'code', e ->> 'code'))
      from jsonb_array_elements(normalized -> 'errors') e
    ), '[]'::jsonb);
    goals := goals || jsonb_build_array(
      coalesce(normalized -> 'definition', '{}'::jsonb) || jsonb_build_object('id', goal_id));
    item_index := item_index + 1;
  end loop;

  if featured is not null and jsonb_typeof(featured) <> 'null' then
    featured_id := private.as_uuid(featured #>> '{}');
    if featured_id is null
        or not exists (select 1 from jsonb_array_elements(goals) g where g ->> 'id' = featured_id::text) then
      errors := errors || private.config_error('featured_goal_id', 'invalid');
    end if;
  end if;

  return jsonb_build_object('goals', goals, 'featured_goal_id', featured_id, 'errors', errors);
end;
$$;

alter function private.normalize_group_config(jsonb) rename to normalize_group_settings;

-- The configuration document: settings, plus optional goals and a featured one.
-- Those two keys appear in the result only when used.
create function private.normalize_group_config(raw jsonb)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  settings jsonb;
  goals jsonb;
  config jsonb;
begin
  if jsonb_typeof(raw) is distinct from 'object' then
    return private.normalize_group_settings(raw);
  end if;
  settings := private.normalize_group_settings(raw - 'goals' - 'featured_goal_id');
  goals := private.normalize_creation_goals(
    nullif(raw -> 'goals', 'null'::jsonb), raw -> 'featured_goal_id');
  config := settings -> 'config';
  if goals -> 'goals' <> '[]'::jsonb then
    config := config || jsonb_build_object('goals', goals -> 'goals');
  end if;
  if goals ->> 'featured_goal_id' is not null then
    config := config || jsonb_build_object('featured_goal_id', goals -> 'featured_goal_id');
  end if;
  return jsonb_build_object(
    'config', config, 'errors', (settings -> 'errors') || (goals -> 'errors'));
end;
$$;

create or replace function public.validate_group_config(config jsonb)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  normalized jsonb;
  errors jsonb;
  zone text := config ->> 'time_zone';
begin
  if auth.uid() is null then
    raise exception 'Sign in to configure a group.' using errcode = '42501';
  end if;
  normalized := private.normalize_group_config(config);
  errors := normalized -> 'errors';
  if zone is null or not private.is_named_time_zone(zone) then
    zone := 'America/Chicago';
  end if;
  errors := errors || coalesce((
    select jsonb_agg(jsonb_build_object(
      'path', 'goals.' || (g.n - 1) || '.deadline_date', 'code', 'deadline_past'))
    from jsonb_array_elements(normalized -> 'config' -> 'goals') with ordinality as g(goal, n)
    where (g.goal ->> 'deadline_date')::date < private.local_date_of(clock_timestamp(), zone)
  ), '[]'::jsonb);
  return jsonb_build_object('valid', errors = '[]'::jsonb, 'errors', errors);
end;
$$;

-- Goal definitions -----------------------------------------------------------------

-- Stores a normalized definition as a new goal activated at t.
create function private.insert_goal(
  grp public.groups, new_goal_id uuid, definition jsonb, creator uuid, goal_position integer,
  t timestamptz
)
returns public.goals
language plpgsql set search_path = ''
as $$
declare
  anchor date := private.local_date_of(t, grp.time_zone);
  personal boolean := definition ->> 'scope' = 'personal';
  result public.goals;
begin
  if (definition ->> 'deadline_date')::date < anchor then
    raise exception 'Choose a deadline that has not passed.'
      using errcode = '22023', detail = 'deadline_past';
  end if;

  insert into public.goals (
    id, group_id, kind, scope, owner_user_id, source_goal_id, name, method, rhythm,
    collective_rhythm, participation, personalized, unit, direction, response_mode,
    response_prompt, deadline_date, anchor_date, activated_at, sort_order, widgets,
    creation_digest, created_by, created_at
  ) values (
    new_goal_id, grp.id, definition ->> 'kind', definition ->> 'scope',
    case when personal then creator end, (definition ->> 'source_goal_id')::uuid,
    definition ->> 'name', definition ->> 'method', definition ->> 'rhythm',
    definition ->> 'collective_rhythm', definition ->> 'participation',
    (definition ->> 'personalized')::boolean, definition ->> 'unit', definition ->> 'direction',
    definition ->> 'response_mode', definition ->> 'response_prompt',
    (definition ->> 'deadline_date')::date, anchor, t, goal_position,
    array(select jsonb_array_elements_text(definition -> 'widgets')),
    md5((definition - 'id')::text), creator, t
  )
  on conflict (id) do nothing
  returning * into result;
  if not found then
    raise exception 'This goal request was already used.'
      using errcode = 'PT409', detail = 'request_reused';
  end if;

  if result.rhythm is not null then
    insert into public.goal_target_versions (
      goal_id, timeline, version, effective_from, target, group_threshold, created_by, created_at
    ) values (
      result.id, 'individual', 1, t, (definition ->> 'target')::numeric,
      (definition ->> 'group_threshold')::smallint, creator, t
    );
  end if;
  if result.collective_rhythm is not null then
    insert into public.goal_target_versions (
      goal_id, timeline, version, effective_from, target, created_by, created_at
    ) values (
      result.id, 'collective', 1, t, (definition ->> 'collective_target')::numeric, creator, t
    );
  end if;
  return result;
end;
$$;

-- The definition as its editor would see it once pending targets take effect.
create function private.goal_stored_definition(g public.goals)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'kind', g.kind, 'scope', g.scope, 'source_goal_id', g.source_goal_id, 'name', g.name,
    'method', g.method, 'participation', g.participation, 'rhythm', g.rhythm,
    'collective_rhythm', g.collective_rhythm, 'personalized', g.personalized, 'unit', g.unit,
    'direction', g.direction, 'target', trim_scale(i.target),
    'group_threshold', case when g.scope = 'shared' then i.group_threshold end,
    'collective_target', trim_scale(c.target), 'response_mode', g.response_mode,
    'response_prompt', g.response_prompt, 'deadline_date', g.deadline_date
  )) || jsonb_build_object('widgets', to_jsonb(g.widgets))
  from (select 1) one
  left join lateral (
    select v.target, v.group_threshold from public.goal_target_versions v
    where v.goal_id = g.id and v.timeline = 'individual'
    order by v.effective_from desc limit 1
  ) i on true
  left join lateral (
    select v.target from public.goal_target_versions v
    where v.goal_id = g.id and v.timeline = 'collective'
    order by v.effective_from desc limit 1
  ) c on true;
$$;

-- TD-01 section 7.1: nothing has been recorded or reached, and no period closed.
create function private.goal_is_draft(g public.goals, zone text, t timestamptz)
returns boolean
language sql stable set search_path = ''
as $$
  select g.archived_at is null and g.achieved_at is null
    and not exists (
      select 1 from public.goal_activity a
      where a.goal_id = private.goal_source_id(g) and a.occurred_at >= g.activated_at)
    and not exists (select 1 from public.goals c where c.source_goal_id = g.id)
    and not exists (select 1 from public.goal_member_achievements h where h.goal_id = g.id)
    and not exists (
      select 1 from unnest(array[g.rhythm, g.collective_rhythm]) as r(rhythm)
      where case
        when r.rhythm is null then false
        when r.rhythm = 'one_time' then coalesce(t >= private.goal_deadline_at(g, zone), false)
        else (select p.closes_at <= t
          from private.timeline_period_at(r.rhythm, g.anchor_date, null, zone, g.activated_at) p)
      end);
$$;

create function private.goal_definition_view(g public.goals, zone text, t timestamptz)
returns jsonb
language sql stable set search_path = ''
as $$
  select private.goal_stored_definition(g) || jsonb_build_object(
    'id', g.id,
    'revision', g.revision,
    'draft', private.goal_is_draft(g, zone, t),
    'pending_targets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'timeline', v.timeline, 'target', trim_scale(v.target),
        'group_threshold', v.group_threshold, 'effective_from', v.effective_from
      ) order by v.timeline)
      from public.goal_target_versions v
      where v.goal_id = g.id and v.effective_from > t
    ), '[]'::jsonb)
  );
$$;

-- Goal views ---------------------------------------------------------------------

-- Current members in the roster order used everywhere.
create function private.group_directory(target_group_id uuid)
returns table (user_id uuid, display_name text, roster_position bigint)
language sql stable set search_path = ''
as $$
  select m.user_id, p.display_name,
    row_number() over (order by (m.role = 'owner') desc, m.joined_at, m.user_id)
  from public.group_members m
  left join public.profiles p on p.id = m.user_id
  where m.group_id = target_group_id;
$$;

create function private.activity_view(
  a public.goal_activity, viewer_id uuid, zone text, t timestamptz
)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'goal_id', a.goal_id, 'kind', a.kind, 'amount', trim_scale(a.amount),
    'local_date', a.local_date, 'occurred_at', a.occurred_at, 'response', a.response,
    'response_prompt', a.response_prompt, 'voided', a.voided_at is not null,
    'can_correct', a.user_id = viewer_id and a.voided_at is null
      and private.activity_correctable(a, zone, t)
  );
$$;

-- Records a goal's accomplishments count: a linked campaign only its window.
create function private.goal_accomplishments(g public.goals, zone text)
returns table (user_id uuid, amount numeric, local_date date)
language sql stable set search_path = ''
as $$
  select c.* from private.goal_contributions(
    g, g.activated_at,
    case when g.kind = 'linked_campaign'
      then least(private.goal_deadline_at(g, zone), g.archived_at) end,
    case when g.kind = 'linked_campaign' then g.achieved_at end) c;
$$;

-- The individual window at t with the bounds its records are read from.
create function private.goal_individual_bounds(g public.goals, zone text, t timestamptz)
returns table (
  period_date date, opens_at timestamptz, closes_at timestamptz, partial boolean, is_open boolean,
  until_at timestamptz, target_instant timestamptz
)
language sql stable set search_path = ''
as $$
  select w.period_date, w.opens_at, w.closes_at, w.partial, w.is_open,
    least(w.closes_at, g.archived_at),
    private.goal_target_instant(g, g.rhythm, w.opens_at, w.closes_at, t)
  from private.goal_window_at(g, 'individual', zone, t) w;
$$;

-- Who an individual-target aggregate expects: the period's population, or
-- every current member for a one-time window.
create function private.goal_population(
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
  select e.user_id from private.eligible_members(g.group_id, opens_at, closes_at) e
  where g.rhythm <> 'one_time';
$$;

create function private.goal_widget_view(
  g public.goals, zone text, subject_id uuid, viewer_id uuid, widget text, t timestamptz
)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  today date := private.local_date_of(t, zone);
  individual record;
  collective record;
  result jsonb;
  total numeric;
  target numeric;
begin
  select * into individual from private.goal_individual_bounds(g, zone, t);
  select * into collective from private.goal_collective_bounds(g, zone, t);

  if widget = 'completion_calendar' then
    select jsonb_build_object(
      'from', greatest(g.anchor_date, today - 89), 'to', today,
      'dates', coalesce(jsonb_agg(distinct a.local_date), '[]'::jsonb)
    ) into result
    from public.goal_activity a
    where a.goal_id = g.id and a.user_id = subject_id and a.voided_at is null
      and a.kind = 'complete' and a.local_date >= today - 89;

  elsif widget = 'goal_streak_personal' then
    with outcomes as materialized (
      select * from private.personal_goal_outcomes(g, subject_id, zone, t)
    )
    select jsonb_build_object(
      'current', s.current_streak, 'longest', s.longest_streak,
      'today', (select jsonb_build_object('outcome', o.outcome) from outcomes o
        where o.period_date = individual.period_date)
    ) into result
    from private.streak_summary(array(select o.outcome from outcomes o order by o.period_date)) s;

  elsif widget = 'goal_streak_group' then
    with outcomes as materialized (
      select * from private.group_goal_outcomes(g, zone, t)
    )
    select jsonb_build_object(
      'current', s.current_streak, 'longest', s.longest_streak,
      'basis', case when g.participation = 'collective' then 'collective' else 'members' end,
      'threshold', case when g.participation <> 'collective'
        then (private.goal_series_at(g.id, 'individual', individual.target_instant)).group_threshold end,
      'today', (select jsonb_build_object(
          'outcome', o.outcome, 'provisional', o.provisional, 'eligible', o.eligible,
          'required', o.required, 'actual', o.actual)
        from outcomes o
        where o.period_date = case when g.participation = 'collective'
          then collective.period_date else individual.period_date end)
    ) into result
    from private.streak_summary(array(select o.outcome from outcomes o order by o.period_date)) s;

  elsif widget in ('accomplishments_personal', 'accomplishments_group') then
    select jsonb_build_object('total', trim_scale(coalesce(sum(a.amount), 0)), 'unit', g.unit)
    into result
    from private.goal_accomplishments(g, zone) a
    where widget = 'accomplishments_group' or a.user_id = subject_id;

  elsif widget = 'combined_attainment' then
    -- Each member counts up to their own target; extra work stays in the total.
    select jsonb_build_object(
      'numerator', trim_scale(coalesce(sum(least(r.actual, r.target)), 0)),
      'denominator', trim_scale(coalesce(sum(r.target), 0)),
      'ratio', trim_scale(round(sum(least(r.actual, r.target)) / nullif(sum(r.target), 0), 4)),
      'total', private.goal_collective_total(g, individual.opens_at, individual.until_at, null),
      'eligible', count(*),
      'met', count(*) filter (where r.met),
      'unit', g.unit
    ) into result
    from private.goal_population(g, individual.opens_at, individual.closes_at, t) e
    cross join lateral private.goal_member_progress(
      g, e.user_id, individual.opens_at, individual.until_at, individual.target_instant) r;

  elsif widget = 'members_meeting_targets' then
    with population as materialized (
      select e.user_id, r.met
      from private.goal_population(g, individual.opens_at, individual.closes_at, t) e
      cross join lateral private.goal_member_progress(
        g, e.user_id, individual.opens_at, individual.until_at, individual.target_instant) r
    )
    select jsonb_build_object(
      'eligible', (select count(*) from population),
      'met', (select count(*) from population p where p.met),
      'members', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'display_name', d.display_name, 'is_you', d.user_id = viewer_id,
          'expected', p.user_id is not null, 'met', r.met, 'state', r.report,
          'actual', r.actual, 'target', r.target
        ) order by d.roster_position), '[]'::jsonb)
        from private.group_directory(g.group_id) d
        left join population p on p.user_id = d.user_id
        cross join lateral private.goal_member_progress(
          g, d.user_id, individual.opens_at, individual.until_at, individual.target_instant) r
      ),
      -- Members who have left since a finished window are counted, not named.
      'former', (
        select case when count(*) > 0 then jsonb_build_object(
          'eligible', count(*), 'met', count(*) filter (where p.met)) end
        from population p
        where not exists (select 1 from public.group_members m
          where m.group_id = g.group_id and m.user_id = p.user_id)
      )
    ) into result;

  elsif widget = 'contribution_breakdown' then
    with contributions as materialized (
      select c.user_id, sum(c.amount) as amount
      from private.goal_contributions(
        g, collective.opens_at, collective.until_at, collective.through_at) c
      group by c.user_id
    )
    select jsonb_build_object(
      'total', trim_scale(coalesce((select sum(c.amount) from contributions c), 0)),
      'unit', g.unit,
      'members', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'display_name', d.display_name, 'is_you', d.user_id = viewer_id,
          'amount', trim_scale(coalesce(c.amount, 0))
        ) order by d.roster_position), '[]'::jsonb)
        from private.group_directory(g.group_id) d
        left join contributions c on c.user_id = d.user_id
      ),
      -- Former members' work stays visible as one unnamed row.
      'former', (
        select case when count(*) > 0
          then jsonb_build_object('amount', trim_scale(sum(c.amount))) end
        from contributions c
        where not exists (select 1 from public.group_members m
          where m.group_id = g.group_id and m.user_id = c.user_id)
      )
    ) into result;

  elsif widget = 'measurement_history' then
    with entries as materialized (
      select a.local_date, a.occurred_at, a.id, a.amount
      from public.goal_activity a
      where a.goal_id = g.id and a.user_id = subject_id and a.voided_at is null
        and a.kind = 'update'
    )
    select jsonb_build_object(
      'unit', g.unit, 'direction', g.direction,
      'target', private.goal_individual_target(g, subject_id, individual.target_instant),
      'baseline', (select trim_scale(e.amount) from entries e order by e.occurred_at, e.id limit 1),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'local_date', r.local_date, 'occurred_at', r.occurred_at, 'value', trim_scale(r.amount)
        ) order by r.occurred_at, r.id)
        from (select * from entries e order by e.occurred_at desc, e.id desc limit 100) r
      ), '[]'::jsonb)
    ) into result;

  elsif widget = 'progress_history_personal' then
    with periods as (
      select p.period_date, p.opens_at, p.ends_at as until_at,
        greatest(p.opens_at, g.activated_at) as target_instant
      from private.goal_periods(g, 'individual', zone, t) p
      union all
      select individual.period_date, individual.opens_at, individual.until_at,
        individual.target_instant
      where g.rhythm = 'one_time'
      order by 1 desc
      limit 12
    )
    select jsonb_build_object('periods', coalesce(jsonb_agg(jsonb_build_object(
      'period_date', p.period_date, 'target', r.target, 'actual', r.actual, 'met', r.met,
      'state', r.report
    ) order by p.period_date), '[]'::jsonb)) into result
    from periods p
    cross join lateral private.goal_member_progress(
      g, subject_id, p.opens_at, p.until_at, p.target_instant) r;

  elsif widget = 'collective_milestone_detail' then
    total := private.goal_collective_total(
      g, collective.opens_at, collective.until_at, collective.through_at);
    target := private.goal_collective_target(g, private.goal_target_instant(
      g, g.collective_rhythm, collective.opens_at, collective.closes_at, t));
    select jsonb_build_object(
      'total', total, 'target', target, 'ratio', trim_scale(round(total / nullif(target, 0), 4)),
      'unit', g.unit, 'achieved_at', g.achieved_at, 'closes_at', collective.closes_at,
      'daily', coalesce(jsonb_agg(jsonb_build_object(
        'local_date', d.local_date, 'amount', trim_scale(d.amount)
      ) order by d.local_date), '[]'::jsonb)
    ) into result
    from (
      select c.local_date, sum(c.amount) as amount
      from private.goal_contributions(
        g, collective.opens_at, collective.until_at, collective.through_at) c
      group by c.local_date
    ) d;
  end if;

  return result;
end;
$$;

-- One goal as the viewer sees it. For a personal goal `me` describes its creator.
create function private.goal_view(
  g public.goals, grp public.groups, viewer_id uuid, t timestamptz
)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  zone text := grp.time_zone;
  today date := private.local_date_of(t, grp.time_zone);
  subject_id uuid := coalesce(g.owner_user_id, viewer_id);
  is_manager boolean;
  individual record;
  collective record;
  progress record;
  baseline numeric;
  ratio numeric;
  me jsonb;
  collective_view jsonb;
  total numeric;
  target numeric;
  widgets jsonb := '{}';
  widget text;
begin
  is_manager := case when g.scope = 'personal' then g.owner_user_id = viewer_id
    else exists (select 1 from public.group_members m
      where m.group_id = g.group_id and m.user_id = viewer_id and m.role = 'owner') end;
  select * into individual from private.goal_individual_bounds(g, zone, t);
  select * into collective from private.goal_collective_bounds(g, zone, t);

  me := jsonb_build_object(
    'completed', g.method = 'complete' and exists (
      select 1 from public.goal_activity a
      where a.goal_id = g.id and a.user_id = subject_id and a.voided_at is null
        and a.kind = 'complete'
        and (coalesce(g.rhythm, g.collective_rhythm) = 'one_time' or a.local_date = today)),
    'reported_incomplete_today', exists (
      select 1 from public.goal_activity a
      where a.goal_id = g.id and a.user_id = subject_id and a.voided_at is null
        and a.kind = 'incomplete' and a.local_date = today),
    'records', coalesce((
      select jsonb_agg(a.record order by a.occurred_at desc, a.id desc)
      from (
        select private.activity_view(r, viewer_id, zone, t) as record, r.occurred_at, r.id
        from public.goal_activity r
        where r.goal_id = g.id and r.user_id = subject_id and r.voided_at is null
        order by r.occurred_at desc, r.id desc
        limit 10
      ) a
    ), '[]'::jsonb)
  );

  if g.rhythm is not null then
    select * into progress from private.goal_member_progress(
      g, subject_id, individual.opens_at, individual.until_at, individual.target_instant);
    if g.method = 'update' then
      select a.amount into baseline from public.goal_activity a
      where a.goal_id = g.id and a.user_id = subject_id and a.voided_at is null and a.kind = 'update'
      order by a.occurred_at, a.id limit 1;
      -- No percentage without a baseline, or when the baseline already met it.
      if baseline is not null and progress.actual is not null
          and not private.meets_target(g.method, g.direction, baseline, progress.target) then
        ratio := least(greatest(
          round((progress.actual - baseline) / (progress.target - baseline), 4), 0), 1);
      end if;
    end if;
    me := me || jsonb_build_object(
      'period', jsonb_build_object('date', individual.period_date,
        'opens_at', individual.opens_at, 'closes_at', individual.closes_at),
      -- Partial: the goal, or this member, started after the period did.
      'partial', individual.partial or (g.rhythm <> 'one_time' and not exists (
        select 1 from public.group_membership_spans s
        where s.group_id = g.group_id and s.user_id = subject_id and s.left_at is null
          and s.joined_at <= individual.opens_at)),
      'target', progress.target,
      'actual', progress.actual,
      'met', progress.met,
      'state', case when not progress.met and not individual.is_open
        then 'not_met' else progress.report end,
      'report', progress.report,
      'baseline', trim_scale(baseline),
      'ratio', trim_scale(ratio),
      'pending_target', (
        select jsonb_build_object('target', trim_scale(p.target), 'effective_from', p.effective_from)
        from (
          select m.target, m.effective_from from public.goal_member_targets m
          where g.personalized and m.goal_id = g.id and m.user_id = subject_id
            and m.effective_from > t
          union all
          select v.target, v.effective_from from public.goal_target_versions v
          where v.goal_id = g.id and v.timeline = 'individual' and v.effective_from > t
            and not (g.personalized and exists (select 1 from public.goal_member_targets m
              where m.goal_id = g.id and m.user_id = subject_id))
        ) p
        order by p.effective_from limit 1
      ),
      'can_set_target', g.personalized and subject_id = viewer_id and individual.is_open
        and (g.rhythm <> 'one_time' or not progress.met)
    );
  end if;

  if g.collective_rhythm is not null then
    total := private.goal_collective_total(
      g, collective.opens_at, collective.until_at, collective.through_at);
    target := private.goal_collective_target(g, private.goal_target_instant(
      g, g.collective_rhythm, collective.opens_at, collective.closes_at, t));
    collective_view := jsonb_build_object(
      'period', jsonb_build_object('date', collective.period_date,
        'opens_at', collective.opens_at, 'closes_at', collective.closes_at),
      'partial', collective.partial,
      'target', target,
      'total', total,
      'ratio', trim_scale(round(total / nullif(target, 0), 4)),
      'state', case
        when g.achieved_at is not null then 'achieved'
        when g.collective_rhythm <> 'one_time' and total >= target then 'achieved'
        when not collective.is_open then 'closed'
        else 'open' end,
      'achieved_at', g.achieved_at,
      'pending_target', (
        select jsonb_build_object('target', trim_scale(v.target), 'effective_from', v.effective_from)
        from public.goal_target_versions v
        where v.goal_id = g.id and v.timeline = 'collective' and v.effective_from > t
        order by v.effective_from limit 1
      ),
      'my_contribution', (
        select trim_scale(coalesce(sum(c.amount), 0))
        from private.goal_contributions(
          g, collective.opens_at, collective.until_at, collective.through_at) c
        where c.user_id = viewer_id)
    );
  end if;

  foreach widget in array g.widgets loop
    widgets := widgets || jsonb_build_object(
      widget, private.goal_widget_view(g, zone, subject_id, viewer_id, widget, t));
  end loop;

  return jsonb_build_object(
    'id', g.id, 'kind', g.kind, 'scope', g.scope, 'name', g.name, 'method', g.method,
    'participation', g.participation, 'rhythm', g.rhythm,
    'collective_rhythm', g.collective_rhythm, 'personalized', g.personalized, 'unit', g.unit,
    'direction', g.direction, 'deadline_date', g.deadline_date, 'activated_at', g.activated_at,
    'archived_at', g.archived_at, 'revision', g.revision,
    'featured', coalesce(grp.featured_goal_id = g.id, false),
    'response', jsonb_build_object('mode', g.response_mode, 'prompt', private.goal_prompt(g)),
    'source', (select jsonb_build_object('id', s.id, 'name', s.name)
      from public.goals s where s.id = g.source_goal_id),
    'creator', case when g.scope = 'personal' then jsonb_build_object(
      'display_name', (select p.display_name from public.profiles p where p.id = g.owner_user_id),
      'is_you', g.owner_user_id = viewer_id) end,
    'can_participate', g.kind <> 'linked_campaign' and private.goal_is_open(g, zone, t)
      and (g.scope = 'shared' or g.owner_user_id = viewer_id),
    'can_manage', is_manager,
    'definition', case when is_manager then private.goal_definition_view(g, zone, t) end,
    'me', case when g.kind <> 'linked_campaign' then me end,
    'collective', collective_view,
    'widgets', widgets
  );
end;
$$;

-- Goal writes ----------------------------------------------------------------------

-- Locks goal rows of one group in ascending id order.
create function private.lock_goals(target_group_id uuid, goal_ids uuid[])
returns void
language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.goals g
  where g.group_id = target_group_id
    and (g.id = any (goal_ids) or g.source_goal_id = goal_ids[1])
  order by g.id
  for no key update;
end;
$$;

-- Shared goals are the owner's; a personal goal is its creator's alone.
create function private.lock_goal_manager(
  target_group_id uuid, goal_scope text, goal_owner_id uuid
)
returns void
language plpgsql set search_path = ''
as $$
begin
  if goal_scope = 'personal' then
    perform 1 from public.group_members m
    where m.group_id = target_group_id and m.user_id = auth.uid()
      and (goal_owner_id is null or goal_owner_id = m.user_id)
    for key share;
  else
    perform 1 from public.group_members m
    where m.group_id = target_group_id and m.user_id = auth.uid() and m.role = 'owner'
    for share;
  end if;
  if not found then
    raise exception 'You cannot manage this goal.' using errcode = '42501';
  end if;
end;
$$;

create function private.save_goal_at(
  target_goal_id uuid, target_group_id uuid, expected_revision integer, definition jsonb,
  at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  creating boolean := expected_revision is null;
  routing public.goals;
  grp public.groups;
  g public.goals;
  changed public.goals;
  source public.goals;
  source_id uuid;
  source_shape jsonb;
  patch jsonb;
  stored jsonb;
  merged jsonb;
  normalized jsonb;
  wanted jsonb;
  stale text[] := '{}';
  definition_changed boolean;
  series text;
  series_rhythm text;
  want_target numeric;
  want_threshold smallint;
  latest public.goal_target_versions;
  current_series public.goal_target_versions;
  w record;
  one_time_changed text[] := '{}';
  member_id uuid;
  next_position integer;
  t timestamptz;
begin
  select * into routing from public.goals where id = target_goal_id;
  if creating then
    perform private.lock_goal_manager(target_group_id,
      coalesce(definition ->> 'scope', 'shared'), null);
    source_id := private.as_uuid(definition ->> 'source_goal_id');
  else
    -- A missing goal and another group's goal are indistinguishable.
    if routing.id is null or routing.group_id is distinct from target_group_id then
      raise exception 'You cannot manage this goal.' using errcode = '42501';
    end if;
    perform private.lock_goal_manager(target_group_id, routing.scope, routing.owner_user_id);
    source_id := routing.source_goal_id;
  end if;
  select * into strict grp from public.groups where id = target_group_id for no key update;
  perform private.lock_goals(grp.id, array[target_goal_id, source_id]);
  t := coalesce(at_time, clock_timestamp());
  if target_goal_id is null or jsonb_typeof(definition) is distinct from 'object' then
    raise exception 'Include the goal and its definition.'
      using errcode = '22023', detail = 'invalid_request';
  end if;
  patch := jsonb_strip_nulls(definition - 'id');

  select * into source from public.goals s
  where s.id = source_id and s.group_id = grp.id and s.scope = 'shared' and s.kind = 'goal'
    and s.method in ('complete', 'add');
  if found then
    source_shape := jsonb_build_object('method', source.method, 'unit', source.unit);
  end if;

  if creating then
    normalized := private.normalize_goal_definition(patch, source_shape);
    if normalized -> 'errors' <> '[]'::jsonb then
      raise exception 'Review the goal.'
        using errcode = '22023',
          detail = normalized -> 'errors' -> 0 ->> 'code',
          hint = (normalized -> 'errors')::text;
    end if;
    wanted := normalized -> 'definition';
    select * into g from public.goals where id = target_goal_id;
    if found then
      if g.group_id <> grp.id or g.created_by <> caller_id
          or g.creation_digest <> md5(wanted::text) then
        raise exception 'This goal request was already used.'
          using errcode = 'PT409', detail = 'request_reused';
      end if;
      return private.goal_view(g, grp, caller_id, t);
    end if;
    if wanted ->> 'scope' = 'personal' and not grp.personal_goals_allowed then
      raise exception 'This group does not allow new personal goals.'
        using errcode = 'PT409', detail = 'personal_goals_disabled';
    end if;
    if wanted ->> 'kind' = 'linked_campaign' and not private.goal_is_open(source, grp.time_zone, t) then
      raise exception 'Link the sprint to an active shared goal.'
        using errcode = '22023', detail = 'invalid_source';
    end if;
    select coalesce(max(sort_order), 0) + 1 into next_position
    from public.goals where group_id = grp.id;
    g := private.insert_goal(grp, target_goal_id, wanted, caller_id, next_position, t);
    return private.goal_view(g, grp, caller_id, t);
  end if;

  select * into strict g from public.goals where id = target_goal_id;
  if g.archived_at is not null then
    raise exception 'This goal is archived.' using errcode = 'PT409', detail = 'goal_closed';
  end if;
  stored := private.goal_stored_definition(g);
  if (patch ? 'kind' and patch ->> 'kind' <> g.kind)
      or (patch ? 'scope' and patch ->> 'scope' <> g.scope)
      or (patch ? 'source_goal_id'
        and private.as_uuid(patch ->> 'source_goal_id') is distinct from g.source_goal_id) then
    raise exception 'Archive this goal and create a new one to change what it is.'
      using errcode = 'PT409', detail = 'goal_definition_locked';
  end if;

  -- Fields the patch leaves out keep their stored values, except those that no
  -- longer apply to the new shape.
  merged := stored || patch;
  if merged ->> 'method' = 'complete' then stale := stale || 'unit'::text; end if;
  if merged ->> 'method' <> 'update' then stale := stale || 'direction'::text; end if;
  if merged ->> 'participation' = 'collective' then
    stale := stale || array['rhythm', 'target', 'group_threshold', 'personalized'];
  elsif merged ->> 'participation' = 'individual' then
    stale := stale || array['collective_rhythm', 'collective_target'];
  end if;
  if merged ->> 'method' = 'complete' and merged ->> 'rhythm' in ('daily', 'one_time') then
    stale := stale || 'target'::text;
  end if;
  if merged ->> 'method' = 'complete' and merged ->> 'rhythm' not in ('weekly', 'every_30_days') then
    stale := stale || 'personalized'::text;
  end if;
  if coalesce(merged ->> 'rhythm', '') <> 'one_time'
      and coalesce(merged ->> 'collective_rhythm', '') <> 'one_time' then
    stale := stale || 'deadline_date'::text;
  end if;
  if merged ->> 'response_mode' = 'none' then stale := stale || 'response_prompt'::text; end if;
  merged := merged - array(select s from unnest(stale) s where not patch ? s);
  if not patch ? 'widgets' then
    merged := merged || jsonb_build_object('widgets', coalesce((
      select jsonb_agg(k) from unnest(g.widgets) k
      where private.goal_widget_compatible(merged, k)), '[]'::jsonb));
  end if;

  normalized := private.normalize_goal_definition(merged, source_shape);
  if normalized -> 'errors' <> '[]'::jsonb then
    raise exception 'Review the goal.'
      using errcode = '22023',
        detail = normalized -> 'errors' -> 0 ->> 'code',
        hint = (normalized -> 'errors')::text;
  end if;
  wanted := normalized -> 'definition';

  -- Values already stored or pending: succeed without writing, even when the
  -- revision is stale, so a lost response can be retried.
  if wanted = private.normalize_goal_definition(stored, source_shape) -> 'definition' then
    return private.goal_view(g, grp, caller_id, t);
  end if;
  if expected_revision <> g.revision then
    raise exception 'This goal has changed. Refresh it before saving again.'
      using errcode = 'PT409', detail = 'goal_changed';
  end if;

  definition_changed := (wanted ->> 'method', wanted ->> 'participation', wanted ->> 'rhythm',
      wanted ->> 'collective_rhythm', (wanted ->> 'personalized')::boolean, wanted ->> 'unit',
      wanted ->> 'direction', (wanted ->> 'deadline_date')::date)
    is distinct from (g.method, g.participation, g.rhythm, g.collective_rhythm, g.personalized,
      g.unit, g.direction, g.deadline_date);
  if definition_changed and not private.goal_is_draft(g, grp.time_zone, t) then
    raise exception 'This goal already has history. Archive it and create a new one.'
      using errcode = 'PT409', detail = 'goal_definition_locked';
  end if;
  if (wanted ->> 'deadline_date')::date is distinct from g.deadline_date
      and (wanted ->> 'deadline_date')::date < private.local_date_of(t, grp.time_zone) then
    raise exception 'Choose a deadline that has not passed.'
      using errcode = '22023', detail = 'deadline_past';
  end if;

  update public.goals x
  set name = wanted ->> 'name', method = wanted ->> 'method',
      participation = wanted ->> 'participation', rhythm = wanted ->> 'rhythm',
      collective_rhythm = wanted ->> 'collective_rhythm',
      personalized = (wanted ->> 'personalized')::boolean, unit = wanted ->> 'unit',
      direction = wanted ->> 'direction', response_mode = wanted ->> 'response_mode',
      response_prompt = wanted ->> 'response_prompt',
      deadline_date = (wanted ->> 'deadline_date')::date,
      widgets = array(select jsonb_array_elements_text(wanted -> 'widgets')),
      revision = x.revision + 1
  where x.id = g.id
  returning * into changed;

  if private.goal_is_draft(g, grp.time_zone, t) then
    -- A draft is edited in place and keeps its activation.
    delete from public.goal_target_versions v where v.goal_id = g.id;
    if definition_changed then
      delete from public.goal_member_targets m where m.goal_id = g.id;
    end if;
    foreach series in array array['individual', 'collective'] loop
      continue when (case series when 'individual' then changed.rhythm
        else changed.collective_rhythm end) is null;
      insert into public.goal_target_versions (
        goal_id, timeline, version, effective_from, target, group_threshold, created_by, created_at
      ) values (
        g.id, series, 1, g.activated_at,
        (wanted ->> case series when 'individual' then 'target' else 'collective_target' end)::numeric,
        case series when 'individual' then (wanted ->> 'group_threshold')::smallint end,
        caller_id, t
      );
    end loop;
    -- A lowered one-time collective target may already be reached.
    perform private.attain_collective(g.id, grp.time_zone, t);
  else
    -- Targets change per timeline (TD-02 section 10).
    foreach series in array array['individual', 'collective'] loop
      series_rhythm := case series when 'individual' then changed.rhythm
        else changed.collective_rhythm end;
      continue when series_rhythm is null;
      want_target := (wanted ->> case series when 'individual' then 'target'
        else 'collective_target' end)::numeric;
      want_threshold := case series when 'individual'
        then (wanted ->> 'group_threshold')::smallint end;
      select * into latest from public.goal_target_versions v
      where v.goal_id = g.id and v.timeline = series
      order by v.effective_from desc limit 1;
      continue when latest.target = want_target
        and latest.group_threshold is not distinct from want_threshold;

      select * into w from private.goal_window_at(changed, series, grp.time_zone, t);
      if series_rhythm = 'one_time' then
        if not w.is_open or (series = 'collective' and changed.achieved_at is not null) then
          raise exception 'This target can no longer change.'
            using errcode = 'PT409', detail = 'target_locked';
        end if;
        one_time_changed := one_time_changed || series;
      else
        delete from public.goal_target_versions v
        where v.goal_id = g.id and v.timeline = series and v.effective_from > t;
        current_series := private.goal_series_at(g.id, series, t);
        continue when current_series.target = want_target
          and current_series.group_threshold is not distinct from want_threshold;
      end if;
      insert into public.goal_target_versions as existing (
        goal_id, timeline, version, effective_from, target, group_threshold, created_by, created_at
      ) values (
        g.id, series,
        (select coalesce(max(v.version), 0) + 1 from public.goal_target_versions v
          where v.goal_id = g.id and v.timeline = series),
        case when series_rhythm = 'one_time' then t else w.closes_at end,
        want_target, want_threshold, caller_id, t
      )
      on conflict on constraint goal_target_versions_goal_id_timeline_effective_from_key
      do update set target = excluded.target, group_threshold = excluded.group_threshold;
    end loop;

    if 'individual' = any (one_time_changed) then
      for member_id in
        select distinct a.user_id from public.goal_activity a
        where a.goal_id = g.id and a.voided_at is null
      loop
        perform private.attain_individual(changed, member_id, null, grp.time_zone, t);
      end loop;
    end if;
    if 'collective' = any (one_time_changed) then
      perform private.attain_collective(g.id, grp.time_zone, t);
    end if;
  end if;

  select * into strict changed from public.goals where id = g.id;
  return private.goal_view(changed, grp, caller_id, t);
end;
$$;

create function private.archive_goal_at(
  target_goal_id uuid, expected_revision integer, at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  routing public.goals;
  grp public.groups;
  g public.goals;
  t timestamptz;
begin
  select * into routing from public.goals where id = target_goal_id;
  perform private.lock_goal_manager(routing.group_id, routing.scope, routing.owner_user_id);
  select * into strict grp from public.groups where id = routing.group_id for no key update;
  perform private.lock_goals(grp.id, array[routing.id, routing.source_goal_id]);
  t := coalesce(at_time, clock_timestamp());
  select * into strict g from public.goals where id = routing.id;

  if g.archived_at is null then
    if expected_revision is distinct from g.revision then
      raise exception 'This goal has changed. Refresh it before archiving.'
        using errcode = 'PT409', detail = 'goal_changed';
    end if;
    if exists (
      select 1 from public.goals c
      where c.source_goal_id = g.id and private.goal_is_open(c, grp.time_zone, t)
    ) then
      raise exception 'End the sprint linked to this goal first.'
        using errcode = 'PT409', detail = 'goal_has_active_sprint';
    end if;
    update public.goals x set archived_at = t, revision = x.revision + 1
    where x.id = g.id returning * into g;
    update public.groups x set featured_goal_id = null
    where x.id = grp.id and x.featured_goal_id = g.id;
  end if;

  return jsonb_build_object('goal_id', g.id, 'archived_at', g.archived_at, 'revision', g.revision);
end;
$$;

create function private.arrange_goals_at(
  target_group_id uuid, expected_revision integer, ordered_goal_ids uuid[],
  new_featured_goal_id uuid, at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  grp public.groups;
  current_order uuid[];
  t timestamptz;
begin
  perform private.lock_goal_manager(target_group_id, 'shared', null);
  select * into strict grp from public.groups where id = target_group_id for no key update;
  perform 1 from public.goals g
  where g.group_id = grp.id and g.scope = 'shared' and g.archived_at is null
  order by g.id for no key update;
  t := coalesce(at_time, clock_timestamp());

  current_order := array(
    select g.id from public.goals g
    where g.group_id = grp.id and g.scope = 'shared' and g.archived_at is null
    order by g.sort_order, g.created_at, g.id);
  if ordered_goal_ids is null or cardinality(ordered_goal_ids) <> cardinality(current_order)
      or not (ordered_goal_ids @> current_order and current_order @> ordered_goal_ids) then
    raise exception 'List every active shared goal once.'
      using errcode = '22023', detail = 'goal_set_mismatch';
  end if;
  if new_featured_goal_id is not null and not new_featured_goal_id = any (current_order) then
    raise exception 'Feature an active shared goal of this group.'
      using errcode = '22023', detail = 'invalid_featured';
  end if;

  if ordered_goal_ids is distinct from current_order
      or new_featured_goal_id is distinct from grp.featured_goal_id then
    if expected_revision is distinct from grp.config_revision then
      raise exception 'The group settings have changed. Refresh them before saving again.'
        using errcode = 'PT409', detail = 'config_changed';
    end if;
    update public.goals g set sort_order = array_position(ordered_goal_ids, g.id)
    where g.id = any (ordered_goal_ids);
    update public.groups x
    set featured_goal_id = new_featured_goal_id, config_revision = x.config_revision + 1
    where x.id = grp.id;
  end if;

  return private.group_config_view(grp.id, t);
end;
$$;

create function private.set_my_goal_target_at(
  target_goal_id uuid, new_target numeric, at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  routing public.goals;
  grp public.groups;
  g public.goals;
  latest numeric;
  w record;
  effective timestamptz;
  t timestamptz;
begin
  select * into routing from public.goals where id = target_goal_id;
  perform 1 from public.group_members m
  where m.group_id = routing.group_id and m.user_id = caller_id for key share;
  if not found then
    raise exception 'You must belong to this group to set a target.' using errcode = '42501';
  end if;
  select * into strict grp from public.groups where id = routing.group_id for share;
  select * into strict g from public.goals where id = routing.id for no key update;
  t := coalesce(at_time, clock_timestamp());
  if g.archived_at is not null then
    raise exception 'This goal is archived.' using errcode = 'PT409', detail = 'goal_closed';
  end if;
  if not g.personalized then
    raise exception 'This goal has one target for everyone.'
      using errcode = 'PT409', detail = 'not_personalized';
  end if;
  if not private.is_valid_target(g.method, g.rhythm, 'individual', new_target) then
    raise exception 'Choose a target this goal allows.'
      using errcode = '22023', detail = 'target_out_of_bounds';
  end if;

  select m.target into latest from public.goal_member_targets m
  where m.goal_id = g.id and m.user_id = caller_id
  order by m.effective_from desc limit 1;

  if latest is distinct from new_target then
    select * into w from private.goal_window_at(g, 'individual', grp.time_zone, t);
    if g.rhythm = 'one_time' then
      if not w.is_open or exists (
        select 1 from public.goal_member_achievements h
        where h.goal_id = g.id and h.user_id = caller_id
      ) then
        raise exception 'This target can no longer change.'
          using errcode = 'PT409', detail = 'target_locked';
      end if;
      effective := t;
    elsif exists (
      select 1 from public.goal_member_targets m
      where m.goal_id = g.id and m.user_id = caller_id and m.effective_from <= t
    ) then
      -- A later change waits for the next period.
      effective := w.closes_at;
      delete from public.goal_member_targets m
      where m.goal_id = g.id and m.user_id = caller_id and m.effective_from > t;
    else
      -- A member's first target applies to the period already open.
      effective := greatest(w.opens_at, g.activated_at);
    end if;
    if effective <= t or new_target is distinct from (
      select m.target from public.goal_member_targets m
      where m.goal_id = g.id and m.user_id = caller_id and m.effective_from <= t
      order by m.effective_from desc limit 1
    ) then
      insert into public.goal_member_targets (goal_id, user_id, effective_from, target, created_at)
      values (g.id, caller_id, effective, new_target, t)
      on conflict (goal_id, user_id, effective_from) do update set target = excluded.target;
    end if;
    perform private.attain_individual(g, caller_id, null, grp.time_zone, t);
  end if;

  return private.goal_view(g, grp, caller_id, t);
end;
$$;

create function private.goal_activity_result(
  activity_id uuid, viewer_id uuid, t timestamptz
)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'activity', private.activity_view(a, viewer_id, grp.time_zone, t),
    'goal', private.goal_view(g, grp, viewer_id, t),
    'check_in_credited', exists (
      select 1 from public.check_in_credits c
      where c.group_id = a.group_id and c.user_id = a.user_id
        and c.opens_at <= a.occurred_at and a.occurred_at < c.closes_at),
    -- One-time collective targets this record reached; stable under retry.
    'achieved_goal_ids', coalesce((
      select jsonb_agg(c.id order by c.id) from public.goals c
      where (c.id = g.id or c.source_goal_id = g.id) and c.achieved_at = a.occurred_at
    ), '[]'::jsonb)
  )
  from public.goal_activity a
  join public.goals g on g.id = a.goal_id
  join public.groups grp on grp.id = a.group_id
  where a.id = activity_id;
$$;

create function private.record_goal_activity_at(
  target_goal_id uuid, request_id uuid, expected_local_date date, activity_kind text,
  amount numeric, response text, expected_prompt text, at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
#variable_conflict use_variable
declare
  caller_id uuid := auth.uid();
  normalized_response text := nullif(private.trim_name(response), '');
  routing public.goals;
  grp public.groups;
  g public.goals;
  existing public.goal_activity;
  campaign_id uuid;
  today date;
  dedupe text;
  t timestamptz;
begin
  select * into routing from public.goals x where x.id = target_goal_id;
  perform 1 from public.group_members m
  where m.group_id = routing.group_id and m.user_id = caller_id for key share;
  if not found then
    raise exception 'You must belong to this group to record progress.' using errcode = '42501';
  end if;
  select * into strict grp from public.groups x where x.id = routing.group_id for share;
  perform private.lock_goals(grp.id, array[routing.id]);
  t := coalesce(at_time, clock_timestamp());
  select * into strict g from public.goals x where x.id = routing.id;

  if g.scope = 'personal' and g.owner_user_id <> caller_id then
    raise exception 'Only its creator records progress on a personal goal.' using errcode = '42501';
  end if;
  if g.kind = 'linked_campaign' then
    raise exception 'Record this on the goal the sprint is linked to.'
      using errcode = 'PT409', detail = 'log_on_source_goal';
  end if;
  if request_id is null or expected_local_date is null then
    raise exception 'Include the request and the date shown.'
      using errcode = '22023', detail = 'invalid_request';
  end if;

  -- A committed retry still succeeds after the day, question, or goal changes.
  select * into existing from public.goal_activity a where a.id = request_id;
  if found then
    if existing.goal_id = g.id and existing.user_id = caller_id
        and existing.kind = activity_kind and existing.amount is not distinct from amount
        and existing.response is not distinct from normalized_response
        and existing.local_date = expected_local_date then
      return private.goal_activity_result(request_id, caller_id, t);
    end if;
    raise exception 'This progress request was already used.'
      using errcode = 'PT409', detail = 'request_reused';
  end if;

  if g.archived_at is not null then
    raise exception 'This goal is archived.' using errcode = 'PT409', detail = 'goal_closed';
  end if;
  today := private.local_date_of(t, grp.time_zone);
  if today <> expected_local_date then
    raise exception 'The day has changed. Refresh and review the goal.'
      using errcode = 'PT409', detail = 'date_changed';
  end if;
  if activity_kind is null or activity_kind not in (g.method, 'incomplete') then
    raise exception 'Choose an action this goal supports.'
      using errcode = '22023', detail = 'invalid_kind';
  end if;
  if (case
      when activity_kind in ('add', 'update') then not private.is_quantity(amount)
        or (activity_kind = 'add' and amount <= 0)
      else amount is not null
    end) then
    raise exception 'Enter a valid amount.' using errcode = '22023', detail = 'invalid_amount';
  end if;
  if char_length(normalized_response) > 1000 then
    raise exception 'Use at most 1,000 characters.'
      using errcode = '22023', detail = 'invalid_response';
  end if;
  if g.response_mode = 'none' and normalized_response is not null then
    raise exception 'This goal does not take a written response.'
      using errcode = '22023', detail = 'response_not_accepted';
  end if;
  if g.response_mode = 'required' and activity_kind <> 'incomplete'
      and normalized_response is null then
    raise exception 'Answer the goal question to record this.'
      using errcode = '22023', detail = 'response_required';
  end if;
  if normalized_response is not null and expected_prompt is distinct from private.goal_prompt(g) then
    raise exception 'The goal question has changed. Refresh and review it.'
      using errcode = 'PT409', detail = 'prompt_changed';
  end if;
  if not private.goal_is_open(g, grp.time_zone, t) then
    raise exception 'This goal is no longer accepting progress.'
      using errcode = 'PT409', detail = 'goal_closed';
  end if;

  if activity_kind = 'complete' then
    dedupe := case when coalesce(g.rhythm, g.collective_rhythm) = 'one_time'
      then 'c:once' else 'c:' || today end;
  elsif activity_kind = 'incomplete' then
    dedupe := 'i:' || today;
    if exists (
      select 1 from public.goal_activity a
      where a.goal_id = g.id and a.user_id = caller_id and a.voided_at is null
        and a.kind = 'complete' and a.local_date = today
    ) then
      raise exception 'You already completed this today.'
        using errcode = 'PT409', detail = 'already_completed';
    end if;
  end if;

  insert into public.goal_activity (
    id, goal_id, group_id, user_id, kind, amount, local_date, occurred_at, dedupe_key,
    response, response_prompt, created_at
  ) values (
    request_id, g.id, grp.id, caller_id, activity_kind, amount, today, t, dedupe,
    normalized_response, case when normalized_response is not null then private.goal_prompt(g) end, t
  )
  on conflict do nothing;
  if not found then
    if exists (select 1 from public.goal_activity a where a.id = request_id) then
      raise exception 'This progress request was already used.'
        using errcode = 'PT409', detail = 'request_reused';
    end if;
    raise exception 'You already recorded this.'
      using errcode = 'PT409', detail = 'already_completed';
  end if;

  perform private.grant_credit(grp.id, caller_id, 'goal_activity', request_id, t);
  if activity_kind <> 'incomplete' then
    perform private.attain_individual(g, caller_id, request_id, grp.time_zone, t);
    perform private.attain_collective(g.id, grp.time_zone, t);
    for campaign_id in
      select c.id from public.goals c where c.source_goal_id = g.id order by c.id
    loop
      perform private.attain_collective(campaign_id, grp.time_zone, t);
    end loop;
  end if;

  return private.goal_activity_result(request_id, caller_id, t);
end;
$$;

create function private.void_goal_activity_at(
  target_activity_id uuid, at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  routing public.goal_activity;
  grp public.groups;
  a public.goal_activity;
  t timestamptz;
begin
  select * into routing from public.goal_activity x where x.id = target_activity_id;
  perform 1 from public.group_members m
  where m.group_id = routing.group_id and m.user_id = caller_id and routing.user_id = caller_id
  for key share;
  if not found then
    raise exception 'Only its author can correct a record.' using errcode = '42501';
  end if;
  select * into strict grp from public.groups x where x.id = routing.group_id for share;
  perform private.lock_goals(grp.id, array[routing.goal_id]);
  t := coalesce(at_time, clock_timestamp());
  select * into strict a from public.goal_activity x where x.id = routing.id;

  if a.voided_at is null then
    if not private.activity_correctable(a, grp.time_zone, t) then
      raise exception 'This record is part of a finished period and can no longer change.'
        using errcode = 'PT409', detail = 'correction_window_closed';
    end if;
    -- The check-in credit stays: the member did take part.
    update public.goal_activity x set voided_at = t, voided_by = caller_id where x.id = a.id;
  end if;

  return jsonb_build_object('activity_id', a.id, 'voided', true);
end;
$$;

-- Reads --------------------------------------------------------------------------

create function private.get_goal_history_at(
  target_goal_id uuid, from_date date, to_date date, member_id uuid,
  at_time timestamptz default null
)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  viewer_id uuid := auth.uid();
  g public.goals;
  grp public.groups;
  subject_id uuid;
  zone text;
  today date;
  range_from date;
  range_to date;
  t timestamptz := coalesce(at_time, clock_timestamp());
  result jsonb;
begin
  select * into g from public.goals x where x.id = target_goal_id;
  if not exists (select 1 from public.group_members m
    where m.group_id = g.group_id and m.user_id = viewer_id) then
    raise exception 'You must belong to this group to view its goals.' using errcode = '42501';
  end if;
  select * into strict grp from public.groups x where x.id = g.group_id;
  zone := grp.time_zone;

  -- A personal goal is always its creator's, and is hidden once they leave.
  subject_id := coalesce(g.owner_user_id, member_id, viewer_id);
  if not exists (select 1 from public.group_members m
    where m.group_id = g.group_id and m.user_id = subject_id) then
    if g.scope = 'personal' then
      raise exception 'This goal is not available.' using errcode = '42501';
    end if;
    raise exception 'Choose a current member.' using errcode = '22023', detail = 'invalid_member';
  end if;

  today := private.local_date_of(t, zone);
  range_to := coalesce(to_date, today);
  range_from := coalesce(from_date, greatest(g.anchor_date, range_to - 365));
  if range_from > range_to or range_to - range_from > 1100 then
    raise exception 'Choose a shorter date range.' using errcode = '22023', detail = 'invalid_range';
  end if;

  select jsonb_build_object(
    'goal_id', g.id,
    'from', range_from,
    'to', range_to,
    'member', jsonb_build_object(
      'display_name', (select p.display_name from public.profiles p where p.id = subject_id),
      'is_you', subject_id = viewer_id),
    'records', coalesce((
      select jsonb_agg(a.record order by a.occurred_at desc, a.id desc)
      from (
        select private.activity_view(r, viewer_id, zone, t) as record, r.occurred_at, r.id
        from public.goal_activity r
        where r.goal_id = private.goal_source_id(g) and r.user_id = subject_id
          and r.voided_at is null and r.local_date between range_from and range_to
          and (g.kind <> 'linked_campaign' or (r.occurred_at >= g.activated_at
            and (g.achieved_at is null or r.occurred_at <= g.achieved_at)
            and coalesce(r.occurred_at
              < least(private.goal_deadline_at(g, zone), g.archived_at), true)))
        order by r.occurred_at desc, r.id desc
        limit 500
      ) a
    ), '[]'::jsonb),
    'periods', coalesce((
      select jsonb_agg(jsonb_build_object(
        'period_date', p.period_date, 'opens_at', p.opens_at, 'closes_at', p.closes_at,
        'partial', p.partial, 'target', r.target, 'actual', r.actual, 'met', r.met,
        'state', r.report, 'outcome', o.outcome
      ) order by p.period_date)
      from (
        select q.period_date, q.opens_at, q.closes_at, q.partial, q.ends_at as until_at,
          greatest(q.opens_at, g.activated_at) as target_instant
        from private.goal_periods(g, 'individual', zone, t) q
        union all
        select b.period_date, b.opens_at, b.closes_at, b.partial, b.until_at, b.target_instant
        from private.goal_individual_bounds(g, zone, t) b
        where g.rhythm = 'one_time'
      ) p
      cross join lateral private.goal_member_progress(
        g, subject_id, p.opens_at, p.until_at, p.target_instant) r
      left join private.personal_goal_outcomes(g, subject_id, zone, t) o
        on o.period_date = p.period_date
      where p.period_date <= range_to
        and coalesce(p.closes_at > private.local_day_start(range_from, zone), true)
    ), '[]'::jsonb),
    'collective_periods', coalesce((
      select jsonb_agg(jsonb_build_object(
        'period_date', p.period_date, 'opens_at', p.opens_at, 'closes_at', p.closes_at,
        'partial', p.partial, 'target', n.target, 'total', n.total, 'met', n.total >= n.target
      ) order by p.period_date)
      from (
        select q.period_date, q.opens_at, q.closes_at, q.partial, q.ends_at as until_at,
          null::timestamptz as through_at, greatest(q.opens_at, g.activated_at) as target_instant
        from private.goal_periods(g, 'collective', zone, t) q
        union all
        select b.period_date, b.opens_at, b.closes_at, b.partial, b.until_at, b.through_at,
          private.goal_target_instant(g, 'one_time', b.opens_at, b.closes_at, t)
        from private.goal_collective_bounds(g, zone, t) b
        where g.collective_rhythm = 'one_time'
      ) p
      cross join lateral (
        select private.goal_collective_total(g, p.opens_at, p.until_at, p.through_at) as total,
          private.goal_collective_target(g, p.target_instant) as target
      ) n
      where p.period_date <= range_to
        and coalesce(p.closes_at > private.local_day_start(range_from, zone), true)
    ), '[]'::jsonb),
    'group_periods', coalesce((
      select jsonb_agg(to_jsonb(o) order by o.period_date)
      from private.group_goal_outcomes(g, zone, t) o
      where o.period_date between range_from - 30 and range_to
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

-- M5 functions that now include goals ----------------------------------------------

create or replace function private.group_config_view(target_group_id uuid, t timestamptz)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'group_id', g.id,
    'config_revision', g.config_revision,
    'name', g.name,
    'description', g.description,
    'icon_key', g.icon_key,
    'banner_key', g.banner_key,
    'banner_focus_y', g.banner_focus_y,
    'time_zone', g.time_zone,
    'personal_goals_allowed', g.personal_goals_allowed,
    'check_in', jsonb_build_object(
      'question', g.check_in_prompt,
      'widgets', to_jsonb(g.check_in_widgets),
      'current', private.check_in_version_view(private.check_in_version_at(g.id, t)),
      'pending', private.check_in_version_view(private.pending_check_in_version(g.id, t))
    ),
    'featured_goal_id', g.featured_goal_id,
    'goals', coalesce((
      select jsonb_agg(private.goal_definition_view(x, g.time_zone, t)
        order by x.sort_order, x.created_at, x.id)
      from public.goals x
      where x.group_id = g.id and x.scope = 'shared' and x.archived_at is null
    ), '[]'::jsonb)
  )
  from public.groups g
  where g.id = target_group_id;
$$;

create or replace function private.post_view(post public.community_posts, viewer_id uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', post.id,
    'type', post.kind,
    'group_id', post.group_id,
    'parent_id', post.parent_id,
    'author_name', post.author_name,
    'author_is_you', coalesce(post.author_id = viewer_id, false),
    'body', post.body,
    'prompt', post.prompt,
    'period_date', post.period_date,
    'goal_id', post.goal_id,
    'celebration', case when post.kind = 'celebration' then (
      select jsonb_build_object(
        'goal_id', g.id, 'name', g.name, 'kind', g.kind, 'method', g.method, 'unit', g.unit,
        'target', private.goal_collective_target(g, g.achieved_at),
        'total', private.goal_collective_total(g, g.activated_at, null, g.achieved_at))
      from public.goals g where g.id = post.goal_id
    ) end,
    'created_at', post.created_at,
    'reactions', jsonb_build_object('encourage', (
      select jsonb_build_object(
        'count', count(*),
        'mine', coalesce(bool_or(r.user_id = viewer_id), false)
      )
      from public.community_reactions r
      where r.post_id = post.id and r.kind = 'encourage'
    ))
  );
$$;

create or replace function private.create_group_with_config_at(
  new_group_id uuid, config jsonb, at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  normalized jsonb;
  settings jsonb;
  check_in jsonb;
  zone text := config ->> 'time_zone';
  zone_fallback boolean := false;
  digest text;
  result public.groups;
  item record;
  t timestamptz;
begin
  if caller_id is null then
    raise exception 'Sign in to create a group.' using errcode = '42501';
  end if;
  if new_group_id is null then
    raise exception 'A group ID is required.' using errcode = '22023', detail = 'invalid_request';
  end if;
  normalized := private.normalize_group_config(config);
  if normalized -> 'errors' <> '[]'::jsonb then
    raise exception 'Review the group settings.'
      using errcode = '22023', detail = (normalized -> 'errors')::text;
  end if;
  settings := normalized -> 'config';
  check_in := settings -> 'check_in';

  if zone is null or not private.is_named_time_zone(zone) then
    zone := 'America/Chicago';
    zone_fallback := true;
  end if;
  digest := md5((settings || jsonb_build_object('time_zone', zone))::text);
  t := coalesce(at_time, clock_timestamp());

  insert into public.groups (
    id, name, created_by, created_at, description, icon_key, banner_key, banner_focus_y,
    time_zone, personal_goals_allowed, check_in_prompt, check_in_widgets, creation_digest
  ) values (
    new_group_id, settings ->> 'name', caller_id, t, settings ->> 'description',
    settings ->> 'icon_key', settings ->> 'banner_key', (settings ->> 'banner_focus_y')::smallint,
    zone, (settings ->> 'personal_goals_allowed')::boolean,
    coalesce(check_in ->> 'question', 'Share how you are doing with your goals.'),
    array(select jsonb_array_elements_text(check_in -> 'widgets')),
    digest
  )
  on conflict (id) do nothing
  returning * into result;

  if found then
    insert into public.group_members (group_id, user_id, role, joined_at)
    values (result.id, caller_id, 'owner', t);

    -- The only in-place update a version receives: creation replaces the default.
    update public.group_check_in_versions v
    set schedule = check_in ->> 'schedule',
        weekday_mask = (check_in ->> 'weekday_mask')::smallint,
        mode = check_in ->> 'mode',
        group_threshold = (check_in ->> 'group_threshold')::smallint,
        activated_at = t,
        effective_from = (
          select p.opens_at from private.timeline_period_at(
            case when check_in ->> 'schedule' = 'weekly' then 'weekly' else 'daily' end,
            null, null, zone, t
          ) p
        )
    where v.group_id = result.id and v.version = 1;

    for item in
      select g.goal, g.n
      from jsonb_array_elements(settings -> 'goals') with ordinality as g(goal, n)
      order by g.n
    loop
      perform private.insert_goal(
        result, (item.goal ->> 'id')::uuid, item.goal - 'id', caller_id, item.n::integer, t);
    end loop;
    update public.groups g set featured_goal_id = (settings ->> 'featured_goal_id')::uuid
    where g.id = result.id and settings ? 'featured_goal_id';
  else
    -- Retrying a request whose response was lost must not create a duplicate.
    select * into result from public.groups g
    where g.id = new_group_id and g.created_by = caller_id and g.creation_digest = digest;
    if not found then
      raise exception 'This group request was already used.'
        using errcode = 'PT409', detail = 'request_reused';
    end if;
  end if;

  return jsonb_build_object(
    'group_id', result.id,
    'name', result.name,
    'time_zone', result.time_zone,
    'time_zone_fallback', zone_fallback,
    'config_revision', result.config_revision
  );
end;
$$;

-- Shared goals in their configured order, then every current member's personal
-- goals: the viewer's first, then roster order.
create function private.group_page_goals(
  grp public.groups, goal_scope text, viewer_id uuid, t timestamptz
)
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(private.goal_view(g, grp, viewer_id, t)
    order by coalesce(g.owner_user_id = viewer_id, false) desc, d.roster_position,
      g.sort_order, g.created_at, g.id), '[]'::jsonb)
  from public.goals g
  left join private.group_directory(grp.id) d on d.user_id = g.owner_user_id
  where g.group_id = grp.id and g.scope = goal_scope and g.archived_at is null
    and (g.scope = 'shared' or d.user_id is not null);
$$;

alter function private.get_group_page_at(uuid, timestamptz) rename to group_page_without_goals_at;

create function private.get_group_page_at(target_group_id uuid, at_time timestamptz default null)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  t timestamptz := coalesce(at_time, clock_timestamp());
  page jsonb;
  grp public.groups;
begin
  -- Authorizes the caller before anything else is read.
  page := private.group_page_without_goals_at(target_group_id, t);
  select * into strict grp from public.groups g where g.id = target_group_id;
  return page || jsonb_build_object(
    'goals', private.group_page_goals(grp, 'shared', auth.uid(), t),
    'personal_goals', private.group_page_goals(grp, 'personal', auth.uid(), t)
  );
end;
$$;

-- Public wrappers ------------------------------------------------------------------

create function public.save_goal(
  goal_id uuid, group_id uuid, expected_revision integer, definition jsonb
)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.save_goal_at($1, $2, $3, $4) $$;

create function public.archive_goal(goal_id uuid, expected_revision integer)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.archive_goal_at($1, $2) $$;

create function public.arrange_goals(
  group_id uuid, expected_revision integer, ordered_goal_ids uuid[],
  featured_goal_id uuid default null
)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.arrange_goals_at($1, $2, $3, $4) $$;

create function public.set_my_goal_target(goal_id uuid, target numeric)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.set_my_goal_target_at($1, $2) $$;

create function public.record_goal_activity(
  goal_id uuid, request_id uuid, expected_local_date date, kind text,
  amount numeric default null, response text default null, expected_prompt text default null
)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.record_goal_activity_at($1, $2, $3, $4, $5, $6, $7) $$;

create function public.void_goal_activity(activity_id uuid)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.void_goal_activity_at($1) $$;

create function public.get_goal_history(
  goal_id uuid, from_date date default null, to_date date default null, user_id uuid default null
)
returns jsonb
language sql stable security definer set search_path = '' set timezone = 'UTC'
as $$ select private.get_goal_history_at($1, $2, $3, $4) $$;

-- Grants ---------------------------------------------------------------------------

do $$
declare
  signature regprocedure;
begin
  foreach signature in array array[
    'private.as_uuid(text)',
    'private.normalize_creation_goals(jsonb, jsonb)',
    'private.normalize_group_config(jsonb)',
    'private.insert_goal(public.groups, uuid, jsonb, uuid, integer, timestamptz)',
    'private.goal_stored_definition(public.goals)',
    'private.goal_is_draft(public.goals, text, timestamptz)',
    'private.goal_definition_view(public.goals, text, timestamptz)',
    'private.group_directory(uuid)',
    'private.activity_view(public.goal_activity, uuid, text, timestamptz)',
    'private.goal_accomplishments(public.goals, text)',
    'private.goal_individual_bounds(public.goals, text, timestamptz)',
    'private.goal_population(public.goals, timestamptz, timestamptz, timestamptz)',
    'private.goal_widget_view(public.goals, text, uuid, uuid, text, timestamptz)',
    'private.goal_view(public.goals, public.groups, uuid, timestamptz)',
    'private.lock_goals(uuid, uuid[])',
    'private.lock_goal_manager(uuid, text, uuid)',
    'private.save_goal_at(uuid, uuid, integer, jsonb, timestamptz)',
    'private.archive_goal_at(uuid, integer, timestamptz)',
    'private.arrange_goals_at(uuid, integer, uuid[], uuid, timestamptz)',
    'private.set_my_goal_target_at(uuid, numeric, timestamptz)',
    'private.goal_activity_result(uuid, uuid, timestamptz)',
    'private.record_goal_activity_at(uuid, uuid, date, text, numeric, text, text, timestamptz)',
    'private.void_goal_activity_at(uuid, timestamptz)',
    'private.get_goal_history_at(uuid, date, date, uuid, timestamptz)',
    'private.group_page_goals(public.groups, text, uuid, timestamptz)',
    'private.get_group_page_at(uuid, timestamptz)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
  end loop;

  foreach signature in array array[
    'public.save_goal(uuid, uuid, integer, jsonb)',
    'public.archive_goal(uuid, integer)',
    'public.arrange_goals(uuid, integer, uuid[], uuid)',
    'public.set_my_goal_target(uuid, numeric)',
    'public.record_goal_activity(uuid, uuid, date, text, numeric, text, text)',
    'public.void_goal_activity(uuid)',
    'public.get_goal_history(uuid, date, date, uuid)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end;
$$;

commit;
