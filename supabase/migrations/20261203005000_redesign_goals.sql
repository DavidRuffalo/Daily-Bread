begin;

-- Redesign M6: goals, targets, activity, validation, and evaluation.
-- Design: TD-01 sections 4.5 to 4.12 and TD-02 sections 2 to 4 and 6 to 9.

-- Tables -----------------------------------------------------------------------

create table public.goals (
  id uuid primary key, -- client request id
  group_id uuid not null references public.groups(id) on delete cascade,
  kind text not null check (kind in ('goal', 'linked_campaign', 'independent_campaign')),
  scope text not null check (scope in ('shared', 'personal')),
  owner_user_id uuid references auth.users(id) on delete cascade,
  -- "no action" is checked after the statement, so deleting a group still cascades.
  source_goal_id uuid references public.goals(id) on delete no action,
  name text not null check (name = private.trim_name(name) and char_length(name) between 1 and 80),
  method text not null check (method in ('complete', 'add', 'update')),
  rhythm text check (rhythm in ('daily', 'weekly', 'every_30_days', 'one_time')),
  collective_rhythm text
    check (collective_rhythm in ('daily', 'weekly', 'every_30_days', 'one_time')),
  participation text not null check (participation in ('individual', 'collective', 'both')),
  personalized boolean not null default false,
  unit text check (unit = private.trim_name(unit) and char_length(unit) between 1 and 40),
  direction text check (direction in ('increase', 'decrease')),
  response_mode text not null default 'none'
    check (response_mode in ('none', 'optional', 'required')),
  response_prompt text check (
    response_prompt = private.trim_name(response_prompt)
    and char_length(response_prompt) between 1 and 300
  ),
  deadline_date date,
  anchor_date date not null,       -- group-local activation date
  activated_at timestamptz not null,
  achieved_at timestamptz,         -- a one-time collective target was reached
  archived_at timestamptz,
  sort_order integer not null,
  widgets text[] not null default '{}',
  revision integer not null default 1 check (revision > 0),
  creation_digest text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((scope = 'personal') = (owner_user_id is not null)),
  check (scope <> 'personal'
    or (kind = 'goal' and participation = 'individual' and not personalized)),
  check ((kind = 'linked_campaign') = (source_goal_id is not null)),
  check (kind = 'goal' or (scope = 'shared' and participation = 'collective'
    and coalesce(collective_rhythm = 'one_time', false))),
  check ((participation <> 'collective') = (rhythm is not null)),
  check ((participation <> 'individual') = (collective_rhythm is not null)),
  check (method <> 'update' or participation = 'individual'),
  check ((method in ('add', 'update')) = (unit is not null)),
  check ((method = 'update') = (direction is not null)),
  check (not personalized or (participation <> 'collective'
    and (method <> 'complete' or coalesce(rhythm in ('weekly', 'every_30_days'), false)))),
  check (deadline_date is null or (deadline_date >= anchor_date
    and (coalesce(rhythm = 'one_time', false)
      or coalesce(collective_rhythm = 'one_time', false)))),
  check (response_mode <> 'none' or response_prompt is null)
);

create index goals_group_idx on public.goals (group_id, scope, archived_at);
create index goals_source_idx on public.goals (source_goal_id);
create index goals_owner_idx on public.goals (owner_user_id);

alter table public.groups
  add column featured_goal_id uuid references public.goals(id) on delete set null;

alter table public.community_posts
  add constraint community_posts_goal_fkey
  foreign key (goal_id) references public.goals(id) on delete cascade;

-- One series per timeline, so individual and collective targets change apart.
create table public.goal_target_versions (
  goal_id uuid not null references public.goals(id) on delete cascade,
  timeline text not null check (timeline in ('individual', 'collective')),
  version integer not null check (version > 0),
  effective_from timestamptz not null,
  target numeric not null check (abs(target) < 1e12 and target = round(target, 4)),
  group_threshold smallint check (group_threshold between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (goal_id, timeline, version),
  unique (goal_id, timeline, effective_from),
  check ((timeline = 'individual') = (group_threshold is not null))
);

-- Personalized targets for the individual timeline.
create table public.goal_member_targets (
  goal_id uuid not null references public.goals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  effective_from timestamptz not null,
  target numeric not null check (abs(target) < 1e12 and target = round(target, 4)),
  created_at timestamptz not null default now(),
  primary key (goal_id, user_id, effective_from)
);

create table public.goal_activity (
  id uuid primary key, -- client request id
  goal_id uuid not null references public.goals(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('complete', 'incomplete', 'add', 'update')),
  amount numeric check (abs(amount) < 1e12 and amount = round(amount, 4)),
  local_date date not null,
  occurred_at timestamptz not null,
  dedupe_key text,
  response text check (
    response = private.trim_name(response) and char_length(response) between 1 and 1000
  ),
  response_prompt text check (char_length(response_prompt) between 1 and 300),
  voided_at timestamptz,
  voided_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind in ('add', 'update')) = (amount is not null)),
  check (kind <> 'add' or amount > 0),
  check (response_prompt is null or response is not null)
);

create unique index goal_activity_dedupe_idx on public.goal_activity (goal_id, user_id, dedupe_key)
  where dedupe_key is not null and voided_at is null;
create index goal_activity_goal_idx on public.goal_activity (goal_id, occurred_at);
create index goal_activity_member_idx on public.goal_activity (group_id, user_id, occurred_at);
create index goal_activity_user_idx on public.goal_activity (user_id);

-- A one-time individual target, once reached, stays reached.
create table public.goal_member_achievements (
  goal_id uuid not null references public.goals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  achieved_at timestamptz not null,
  activity_id uuid references public.goal_activity(id) on delete set null, -- null: a target change
  primary key (goal_id, user_id)
);

create index goal_member_achievements_user_idx on public.goal_member_achievements (user_id);

alter table public.goals enable row level security;
alter table public.goal_target_versions enable row level security;
alter table public.goal_member_targets enable row level security;
alter table public.goal_activity enable row level security;
alter table public.goal_member_achievements enable row level security;
revoke all on public.goals, public.goal_target_versions, public.goal_member_targets,
  public.goal_activity, public.goal_member_achievements
  from public, anon, authenticated;

-- Validation -------------------------------------------------------------------

create function private.is_quantity(x numeric)
returns boolean
language sql immutable set search_path = ''
as $$
  -- abs() also rejects NaN and the infinities.
  select coalesce(abs(x) < 1e12 and x = round(x, 4), false);
$$;

-- The bounds of TD-02 section 13.
create function private.is_valid_target(method text, rhythm text, timeline text, x numeric)
returns boolean
language sql immutable set search_path = ''
as $$
  select private.is_quantity(x) and case
    when method = 'update' then timeline = 'individual'
    when method = 'add' then x > 0
    when x <> trunc(x) then false
    when timeline = 'collective' then x between 1 and 1000000
    when rhythm = 'weekly' then x between 1 and 7
    when rhythm = 'every_30_days' then x between 1 and 30
    else x = 1
  end;
$$;

create function private.goal_widget_keys()
returns text[]
language sql immutable set search_path = ''
as $$
  select array[
    'completion_calendar', 'goal_streak_personal', 'goal_streak_group',
    'accomplishments_personal', 'accomplishments_group', 'combined_attainment',
    'members_meeting_targets', 'contribution_breakdown', 'measurement_history',
    'progress_history_personal', 'collective_milestone_detail'
  ];
$$;

-- `goal` is a goal definition object; TD-01 section 4.12.
create function private.goal_widget_compatible(goal jsonb, widget text)
returns boolean
language sql immutable set search_path = ''
as $$
  with g as (
    select goal ->> 'method' as method,
      goal ->> 'participation' as participation,
      goal ->> 'scope' = 'shared' as shared,
      goal ->> 'kind' = 'linked_campaign' as linked,
      coalesce(goal ->> 'rhythm' in ('daily', 'weekly', 'every_30_days'), false) as recurring,
      goal ->> 'rhythm' is not null as individual,
      coalesce(goal ->> 'collective_rhythm' in ('daily', 'weekly', 'every_30_days'), false)
        as collective_recurring
  )
  select coalesce(case widget
    when 'completion_calendar' then method = 'complete' and recurring
    when 'goal_streak_personal' then recurring
    when 'goal_streak_group' then shared
      and (recurring or (participation = 'collective' and collective_recurring))
    when 'accomplishments_personal' then method in ('complete', 'add')
    when 'accomplishments_group' then shared and method in ('complete', 'add')
    when 'combined_attainment' then shared and participation in ('individual', 'both')
      and method in ('complete', 'add')
    when 'members_meeting_targets' then shared and participation in ('individual', 'both')
    when 'contribution_breakdown' then participation in ('collective', 'both') or linked
    when 'measurement_history' then method = 'update'
    when 'progress_history_personal' then individual
    when 'collective_milestone_detail' then participation in ('collective', 'both')
    else false
  end, false)
  from g;
$$;

-- Initial selections only (07 section 6). Linked campaigns preselect nothing.
create function private.default_goal_widgets(goal jsonb)
returns text[]
language sql immutable set search_path = ''
as $$
  select array(
    select k.key
    from unnest(private.goal_widget_keys()) with ordinality as k(key, n)
    where goal ->> 'kind' <> 'linked_campaign'
      and private.goal_widget_compatible(goal, k.key)
      and (
        k.key in ('completion_calendar', 'measurement_history', 'contribution_breakdown')
        or (k.key = 'accomplishments_group' and goal ->> 'method' = 'add')
      )
    order by k.n
  );
$$;

-- Returns {definition, errors}. The definition is complete and normalized when
-- errors is empty. `source` supplies a linked campaign's inherited method and
-- unit. A null value means not provided; "" clears an optional text or date.
create function private.normalize_goal_definition(raw jsonb, source jsonb default null)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  errors jsonb := '[]';
  key text;
  kind_value text := 'goal';
  scope_value text := 'shared';
  name_value text;
  method_value text;
  participation_value text;
  rhythm_value text;
  collective_value text;
  personalized_value boolean := false;
  unit_value text;
  direction_value text;
  target_value numeric;
  threshold_value integer;
  collective_target_value numeric;
  response_value text := 'none';
  prompt_value text;
  deadline_value date;
  source_value uuid;
  has_individual boolean;
  has_collective boolean;
  shape jsonb;
  widgets_value text[];
  requested text[];
  rejected text;
begin
  if jsonb_typeof(raw) is distinct from 'object' then
    return jsonb_build_object('definition', null, 'errors', private.config_error('', 'invalid_type'));
  end if;
  raw := jsonb_strip_nulls(raw);

  for key in select jsonb_object_keys(raw) loop
    if key <> all (array['id', 'kind', 'scope', 'source_goal_id', 'name', 'method', 'participation',
        'rhythm', 'collective_rhythm', 'personalized', 'unit', 'direction', 'target',
        'group_threshold', 'collective_target', 'response_mode', 'response_prompt',
        'deadline_date', 'widgets']) then
      errors := errors || private.config_error(key, 'unknown_field');
    elsif key = any (array['id', 'kind', 'scope', 'source_goal_id', 'name', 'method',
        'participation', 'rhythm', 'collective_rhythm', 'unit', 'direction', 'response_mode',
        'response_prompt', 'deadline_date'])
        and jsonb_typeof(raw -> key) <> 'string' then
      errors := errors || private.config_error(key, 'invalid_type');
      raw := raw - key;
    end if;
  end loop;

  kind_value := coalesce(raw ->> 'kind', 'goal');
  if kind_value <> all (array['goal', 'linked_campaign', 'independent_campaign']) then
    errors := errors || private.config_error('kind', 'invalid');
    kind_value := 'goal';
  end if;
  scope_value := coalesce(raw ->> 'scope', 'shared');
  if scope_value <> all (array['shared', 'personal']) then
    errors := errors || private.config_error('scope', 'invalid');
    scope_value := 'shared';
  elsif scope_value = 'personal' and kind_value <> 'goal' then
    errors := errors || private.config_error('scope', 'incompatible');
  end if;

  name_value := private.trim_name(raw ->> 'name');
  if name_value is null then
    errors := errors || private.config_error('name', 'required');
  elsif char_length(name_value) not between 1 and 80 then
    errors := errors || private.config_error('name', 'invalid_length');
  end if;

  if kind_value = 'linked_campaign' then
    begin
      source_value := (raw ->> 'source_goal_id')::uuid;
    exception when invalid_text_representation then
      source_value := null;
    end;
    if source_value is null or source is null then
      errors := errors || private.config_error('source_goal_id',
        case when raw ->> 'source_goal_id' is null then 'required' else 'invalid_source' end);
    end if;
    method_value := source ->> 'method';
    unit_value := source ->> 'unit';
    if raw ->> 'method' is not null and source is not null and raw ->> 'method' <> method_value then
      errors := errors || private.config_error('method', 'source_mismatch');
    end if;
    if raw ->> 'unit' is not null and source is not null
        and private.trim_name(raw ->> 'unit') is distinct from unit_value then
      errors := errors || private.config_error('unit', 'source_mismatch');
    end if;
  else
    if raw ->> 'source_goal_id' is not null then
      errors := errors || private.config_error('source_goal_id', 'not_applicable');
    end if;
    method_value := raw ->> 'method';
    if method_value is null then
      errors := errors || private.config_error('method', 'required');
    elsif method_value <> all (array['complete', 'add', 'update']) then
      errors := errors || private.config_error('method', 'invalid');
      method_value := null;
    end if;
  end if;

  participation_value := coalesce(raw ->> 'participation',
    case when kind_value = 'goal' then 'individual' else 'collective' end);
  if participation_value <> all (array['individual', 'collective', 'both']) then
    errors := errors || private.config_error('participation', 'invalid');
    participation_value := 'individual';
  elsif (kind_value <> 'goal' and participation_value <> 'collective')
      or (scope_value = 'personal' and participation_value <> 'individual')
      or (method_value = 'update' and participation_value <> 'individual') then
    errors := errors || private.config_error('participation', 'incompatible');
  end if;
  has_individual := participation_value <> 'collective';
  has_collective := participation_value <> 'individual';

  rhythm_value := raw ->> 'rhythm';
  if not has_individual then
    if rhythm_value is not null then
      errors := errors || private.config_error('rhythm', 'not_applicable');
      rhythm_value := null;
    end if;
  elsif rhythm_value is null then
    errors := errors || private.config_error('rhythm', 'required');
  elsif rhythm_value <> all (array['daily', 'weekly', 'every_30_days', 'one_time']) then
    errors := errors || private.config_error('rhythm', 'invalid');
    rhythm_value := null;
  end if;

  collective_value := coalesce(raw ->> 'collective_rhythm',
    case when kind_value <> 'goal' then 'one_time' end);
  if not has_collective then
    if collective_value is not null then
      errors := errors || private.config_error('collective_rhythm', 'not_applicable');
      collective_value := null;
    end if;
  elsif collective_value is null then
    errors := errors || private.config_error('collective_rhythm', 'required');
  elsif collective_value <> all (array['daily', 'weekly', 'every_30_days', 'one_time'])
      or (kind_value <> 'goal' and collective_value <> 'one_time') then
    errors := errors || private.config_error('collective_rhythm', 'invalid');
    collective_value := null;
  end if;

  if kind_value <> 'linked_campaign' then
    unit_value := nullif(private.trim_name(raw ->> 'unit'), '');
    if method_value = 'complete' then
      if unit_value is not null then
        errors := errors || private.config_error('unit', 'not_applicable');
      end if;
    elsif method_value is not null then
      if unit_value is null then
        errors := errors || private.config_error('unit', 'required');
      elsif char_length(unit_value) > 40 then
        errors := errors || private.config_error('unit', 'invalid_length');
      end if;
    end if;
  end if;

  direction_value := raw ->> 'direction';
  if method_value = 'update' then
    if direction_value is null then
      errors := errors || private.config_error('direction', 'required');
    elsif direction_value <> all (array['increase', 'decrease']) then
      errors := errors || private.config_error('direction', 'invalid');
    end if;
  elsif direction_value is not null then
    errors := errors || private.config_error('direction', 'not_applicable');
  end if;

  if raw ? 'personalized' then
    if jsonb_typeof(raw -> 'personalized') <> 'boolean' then
      errors := errors || private.config_error('personalized', 'invalid_type');
    else
      personalized_value := (raw ->> 'personalized')::boolean;
      if personalized_value and (not has_individual or scope_value = 'personal'
          or (method_value = 'complete'
            and coalesce(rhythm_value not in ('weekly', 'every_30_days'), true))) then
        errors := errors || private.config_error('personalized', 'incompatible');
      end if;
    end if;
  end if;

  if raw ? 'target' then
    if not has_individual then
      errors := errors || private.config_error('target', 'not_applicable');
    elsif jsonb_typeof(raw -> 'target') <> 'number' then
      errors := errors || private.config_error('target', 'invalid_type');
    else
      target_value := (raw ->> 'target')::numeric;
      if method_value is not null and rhythm_value is not null
          and not private.is_valid_target(method_value, rhythm_value, 'individual', target_value) then
        errors := errors || private.config_error('target', 'out_of_range');
      end if;
    end if;
  elsif has_individual then
    -- Completing once is the only possible daily or one-time target.
    if method_value = 'complete' and rhythm_value in ('daily', 'one_time') then
      target_value := 1;
    else
      errors := errors || private.config_error('target', 'required');
    end if;
  end if;

  if has_individual then
    threshold_value := 100;
  end if;
  if raw ? 'group_threshold' then
    if not has_individual or scope_value = 'personal' then
      errors := errors || private.config_error('group_threshold', 'not_applicable');
    elsif private.is_integer_between(raw -> 'group_threshold', 1, 100) then
      threshold_value := (raw ->> 'group_threshold')::numeric::integer;
    else
      errors := errors || private.config_error('group_threshold', 'out_of_range');
    end if;
  end if;

  if raw ? 'collective_target' then
    if not has_collective then
      errors := errors || private.config_error('collective_target', 'not_applicable');
    elsif jsonb_typeof(raw -> 'collective_target') <> 'number' then
      errors := errors || private.config_error('collective_target', 'invalid_type');
    else
      collective_target_value := (raw ->> 'collective_target')::numeric;
      if method_value is not null and collective_value is not null and not private.is_valid_target(
          method_value, collective_value, 'collective', collective_target_value) then
        errors := errors || private.config_error('collective_target', 'out_of_range');
      end if;
    end if;
  elsif has_collective then
    errors := errors || private.config_error('collective_target', 'required');
  end if;

  response_value := coalesce(raw ->> 'response_mode', 'none');
  if response_value <> all (array['none', 'optional', 'required']) then
    errors := errors || private.config_error('response_mode', 'invalid');
    response_value := 'none';
  elsif kind_value = 'linked_campaign' and response_value <> 'none' then
    -- A linked campaign has no logging action of its own.
    errors := errors || private.config_error('response_mode', 'not_applicable');
  end if;
  prompt_value := nullif(private.trim_name(raw ->> 'response_prompt'), '');
  if prompt_value is not null then
    if response_value = 'none' then
      errors := errors || private.config_error('response_prompt', 'not_applicable');
    elsif char_length(prompt_value) > 300 then
      errors := errors || private.config_error('response_prompt', 'invalid_length');
    end if;
  end if;

  if nullif(raw ->> 'deadline_date', '') is not null then
    if raw ->> 'deadline_date' !~ '^\d{4}-\d{2}-\d{2}$' then
      errors := errors || private.config_error('deadline_date', 'invalid');
    else
      begin
        deadline_value := make_date(
          substr(raw ->> 'deadline_date', 1, 4)::integer,
          substr(raw ->> 'deadline_date', 6, 2)::integer,
          substr(raw ->> 'deadline_date', 9, 2)::integer);
      exception when datetime_field_overflow then
        errors := errors || private.config_error('deadline_date', 'invalid');
      end;
      if not coalesce(rhythm_value = 'one_time', false)
          and not coalesce(collective_value = 'one_time', false) then
        errors := errors || private.config_error('deadline_date', 'not_applicable');
      end if;
    end if;
  end if;

  shape := jsonb_build_object(
    'kind', kind_value, 'scope', scope_value, 'method', method_value,
    'participation', participation_value, 'rhythm', rhythm_value,
    'collective_rhythm', collective_value
  );
  if not raw ? 'widgets' then
    widgets_value := private.default_goal_widgets(shape);
  elsif jsonb_typeof(raw -> 'widgets') <> 'array' then
    errors := errors || private.config_error('widgets', 'invalid_type');
    widgets_value := '{}';
  else
    requested := array(select jsonb_array_elements_text(raw -> 'widgets'));
    select string_agg(distinct coalesce(w, 'null'), ',') into rejected
    from unnest(requested) w
    where w is null or not private.goal_widget_compatible(shape, w);
    if rejected is not null then
      errors := errors || private.config_error('widgets', 'incompatible_widgets:' || rejected);
    end if;
    widgets_value := array(
      select k.key from unnest(private.goal_widget_keys()) with ordinality as k(key, n)
      where k.key = any (requested) order by k.n
    );
  end if;

  return jsonb_build_object(
    'errors', errors,
    'definition', shape || jsonb_build_object(
      'source_goal_id', source_value,
      'name', name_value,
      'personalized', personalized_value,
      'unit', unit_value,
      'direction', direction_value,
      'target', trim_scale(target_value),
      'group_threshold', threshold_value,
      'collective_target', trim_scale(collective_target_value),
      'response_mode', response_value,
      'response_prompt', prompt_value,
      'deadline_date', deadline_value,
      'widgets', to_jsonb(widgets_value)
    )
  );
end;
$$;

-- Windows and targets ----------------------------------------------------------

-- A goal with no custom question asks one generated from its name.
create function private.goal_prompt(g public.goals)
returns text
language sql immutable set search_path = ''
as $$
  select case when g.response_mode <> 'none'
    then coalesce(g.response_prompt, 'How did "' || g.name || '" go?') end;
$$;

-- The first instant after a goal's date-only deadline, if it has one.
create function private.goal_deadline_at(g public.goals, zone text)
returns timestamptz
language sql stable set search_path = ''
as $$
  select private.local_day_start(g.deadline_date + 1, zone);
$$;

-- The window of one timeline that contains instant t: the recurring period, or
-- the one-time window. No row before activation or for an absent timeline.
-- `closed_at` is where the window actually ends: archiving truncates it.
create function private.goal_window_at(g public.goals, timeline text, zone text, t timestamptz)
returns table (
  period_date date, opens_at timestamptz, closes_at timestamptz, partial boolean, is_open boolean
)
language plpgsql stable set search_path = ''
as $$
declare
  timeline_rhythm text := case timeline when 'individual' then g.rhythm else g.collective_rhythm end;
begin
  if timeline_rhythm is null or t < g.activated_at then
    return;
  end if;
  if timeline_rhythm = 'one_time' then
    return query
      select g.anchor_date, g.activated_at, w.closes_at, false,
        g.archived_at is null and (w.closes_at is null or t < w.closes_at)
      from private.one_time_window(g.activated_at, g.deadline_date,
        case timeline when 'collective' then g.achieved_at end, zone) w;
  else
    return query
      select p.period_date, p.opens_at, p.closes_at, g.activated_at > p.opens_at,
        g.archived_at is null
      from private.timeline_period_at(timeline_rhythm, g.anchor_date, null, zone, t) p;
  end if;
end;
$$;

create function private.goal_is_open(g public.goals, zone text, t timestamptz)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from unnest(array['individual', 'collective']) as l(timeline)
    cross join lateral private.goal_window_at(g, l.timeline, zone, t) w
    where w.is_open
  );
$$;

-- Every period of a recurring timeline that has opened by t. `ends_at` is the
-- close, or the archive instant when that truncated the period.
create function private.goal_periods(g public.goals, timeline text, zone text, t timestamptz)
returns table (
  period_date date, opens_at timestamptz, closes_at timestamptz, ends_at timestamptz,
  partial boolean, truncated boolean
)
language sql stable set search_path = ''
as $$
  select p.period_date, p.opens_at, p.closes_at, least(p.closes_at, g.archived_at),
    g.activated_at > p.opens_at, coalesce(g.archived_at < p.closes_at, false)
  from (
    select case timeline when 'individual' then g.rhythm else g.collective_rhythm end as rhythm
  ) r
  cross join lateral private.timeline_periods(
    r.rhythm, g.anchor_date, null, zone, g.anchor_date, private.local_date_of(t, zone)) p
  where r.rhythm in ('daily', 'weekly', 'every_30_days')
    and p.opens_at <= t
    and (g.archived_at is null or p.opens_at < g.archived_at)
  order by p.opens_at;
$$;

-- The series version in force at an instant.
create function private.goal_series_at(target_goal_id uuid, timeline text, at_instant timestamptz)
returns public.goal_target_versions
language sql stable set search_path = ''
as $$
  select v.* from public.goal_target_versions v
  where v.goal_id = target_goal_id and v.timeline = goal_series_at.timeline
    and v.effective_from <= at_instant
  order by v.effective_from desc
  limit 1;
$$;

-- A member's individual target at an instant (TD-02 section 6.3).
create function private.goal_individual_target(
  g public.goals, member_id uuid, at_instant timestamptz
)
returns numeric
language sql stable set search_path = ''
as $$
  select trim_scale(coalesce(
    case when g.personalized then (
      select m.target from public.goal_member_targets m
      where m.goal_id = g.id and m.user_id = member_id and m.effective_from <= at_instant
      order by m.effective_from desc
      limit 1
    ) end,
    (private.goal_series_at(g.id, 'individual', at_instant)).target
  ));
$$;

create function private.goal_collective_target(g public.goals, at_instant timestamptz)
returns numeric
language sql stable set search_path = ''
as $$
  select trim_scale((private.goal_series_at(g.id, 'collective', at_instant)).target);
$$;

-- The instant whose target governs a window (TD-02 section 6.3): the start of
-- a recurring period, or "now or the close" for a one-time window.
create function private.goal_target_instant(
  g public.goals, timeline_rhythm text, opens_at timestamptz, closes_at timestamptz, t timestamptz
)
returns timestamptz
language sql immutable set search_path = ''
as $$
  select case
    when timeline_rhythm = 'one_time' then least(t, closes_at, g.archived_at)
    else greatest(opens_at, g.activated_at)
  end;
$$;

-- Evaluation -------------------------------------------------------------------

create function private.meets_target(method text, direction text, actual numeric, target numeric)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(case
    when method = 'update' and direction = 'decrease' then actual <= target
    else actual >= target
  end, false);
$$;

-- One member's progress in a window of the individual timeline. `until_at` null
-- leaves the window open-ended. A one-time target is met only by its stored
-- attainment; a recurring one by the records in the window.
create function private.goal_member_progress(
  g public.goals, member_id uuid, from_at timestamptz, until_at timestamptz,
  target_instant timestamptz
)
returns table (target numeric, actual numeric, met boolean, report text)
language sql stable set search_path = ''
as $$
  with records as (
    select a.id, a.kind, a.amount, a.occurred_at
    from public.goal_activity a
    where a.goal_id = g.id and a.user_id = member_id and a.voided_at is null
      and a.occurred_at >= from_at and (until_at is null or a.occurred_at < until_at)
  ), measured as (
    select
      private.goal_individual_target(g, member_id, target_instant) as target,
      case g.method
        when 'complete' then (
          select case when g.rhythm = 'one_time' then least(count(*), 1) else count(*) end
          from records r where r.kind = 'complete')::numeric
        when 'add' then (
          select coalesce(sum(r.amount), 0) from records r where r.kind = 'add')
        else (
          select r.amount from records r where r.kind = 'update'
          order by r.occurred_at desc, r.id desc limit 1)
      end as actual,
      exists (select 1 from records r where r.kind <> 'incomplete') as progressed,
      exists (select 1 from records r where r.kind = 'incomplete') as incomplete
  ), judged as (
    select m.*,
      case when g.rhythm = 'one_time' then exists (
        select 1 from public.goal_member_achievements h
        where h.goal_id = g.id and h.user_id = member_id
      ) else private.meets_target(g.method, g.direction, m.actual, m.target) end as met
    from measured m
  )
  select j.target, trim_scale(j.actual), j.met,
    case
      when j.met then 'met'
      when j.progressed then 'in_progress'
      when j.incomplete then 'reported_incomplete'
      else 'unreported'
    end
  from judged j;
$$;

-- The goal whose records a goal or linked campaign counts.
create function private.goal_source_id(g public.goals)
returns uuid
language sql immutable set search_path = ''
as $$
  select coalesce(g.source_goal_id, g.id);
$$;

-- Records that count toward a collective window, from every contributor,
-- including former members. `through_at` is inclusive: the record that
-- achieves a one-time target belongs to it.
create function private.goal_contributions(
  g public.goals, from_at timestamptz, until_at timestamptz, through_at timestamptz
)
returns table (user_id uuid, amount numeric, local_date date)
language sql stable set search_path = ''
as $$
  select a.user_id,
    case when g.method = 'add' then a.amount else 1 end,
    a.local_date
  from public.goal_activity a
  where a.goal_id = private.goal_source_id(g) and a.voided_at is null
    and a.kind = case when g.method = 'add' then 'add' else 'complete' end
    and a.occurred_at >= from_at
    and (until_at is null or a.occurred_at < until_at)
    and (through_at is null or a.occurred_at <= through_at);
$$;

-- The bounds of the collective window that contains t, ready for the function above.
create function private.goal_collective_bounds(g public.goals, zone text, t timestamptz)
returns table (
  period_date date, opens_at timestamptz, closes_at timestamptz, partial boolean, is_open boolean,
  until_at timestamptz, through_at timestamptz
)
language sql stable set search_path = ''
as $$
  select w.period_date, w.opens_at, w.closes_at, w.partial, w.is_open,
    case when g.collective_rhythm = 'one_time'
      then least(private.goal_deadline_at(g, zone), g.archived_at)
      else least(w.closes_at, g.archived_at) end,
    case when g.collective_rhythm = 'one_time' then g.achieved_at end
  from private.goal_window_at(g, 'collective', zone, t) w;
$$;

create function private.goal_collective_total(
  g public.goals, from_at timestamptz, until_at timestamptz, through_at timestamptz
)
returns numeric
language sql stable set search_path = ''
as $$
  select trim_scale(coalesce(sum(c.amount), 0))
  from private.goal_contributions(g, from_at, until_at, through_at) c;
$$;

-- Attainment -------------------------------------------------------------------

-- Stores a one-time individual attainment the first time it holds at t. The
-- caller holds the goal row lock.
create function private.attain_individual(
  g public.goals, member_id uuid, activity uuid, zone text, t timestamptz
)
returns void
language plpgsql set search_path = ''
as $$
declare
  w record;
  progress record;
  reached boolean;
begin
  if g.rhythm is distinct from 'one_time' then
    return;
  end if;
  select * into w from private.goal_window_at(g, 'individual', zone, t);
  if not found or not w.is_open then
    return;
  end if;
  select * into progress from private.goal_member_progress(g, member_id, g.activated_at, null, t);
  reached := case g.method
    when 'complete' then progress.actual >= 1
    -- A total of nothing, or no measurement, never attains anything.
    else progress.report <> 'unreported' and progress.report <> 'reported_incomplete'
      and private.meets_target(g.method, g.direction, progress.actual, progress.target)
  end;
  if reached then
    insert into public.goal_member_achievements (goal_id, user_id, achieved_at, activity_id)
    values (g.id, member_id, t, activity)
    on conflict (goal_id, user_id) do nothing;
  end if;
end;
$$;

-- Marks a one-time collective target reached and celebrates it exactly once.
-- The caller holds the goal row lock. Recurring targets never celebrate.
create function private.attain_collective(target_goal_id uuid, zone text, t timestamptz)
returns void
language plpgsql set search_path = ''
as $$
declare
  g public.goals;
  w record;
begin
  select * into strict g from public.goals where id = target_goal_id;
  if g.collective_rhythm is distinct from 'one_time' or g.achieved_at is not null then
    return;
  end if;
  select * into w from private.goal_collective_bounds(g, zone, t);
  if not found or not w.is_open then
    return;
  end if;
  if private.goal_collective_total(g, w.opens_at, w.until_at, null)
      >= private.goal_collective_target(g, t) then
    update public.goals set achieved_at = t where id = g.id;
    insert into public.community_posts (id, group_id, kind, goal_id, created_at)
    values (gen_random_uuid(), g.group_id, 'celebration', g.id, t)
    on conflict do nothing;
  end if;
end;
$$;

-- Streak outcomes ----------------------------------------------------------------

-- TD-02 section 8.1, personal goal streak.
create function private.personal_goal_outcomes(
  g public.goals, member_id uuid, zone text, t timestamptz
)
returns table (period_date date, outcome text)
language sql stable set search_path = ''
as $$
  select p.period_date,
    case
      when not (m.full_period or m.joined_during) then 'neutral'
      when r.met then 'success'
      when p.partial or p.truncated or not m.full_period then 'neutral'
      when p.closes_at > t then 'pending'
      else 'fail'
    end
  from private.goal_periods(g, 'individual', zone, t) p
  cross join lateral private.goal_member_progress(
    g, member_id, p.opens_at, p.ends_at,
    private.goal_target_instant(g, g.rhythm, p.opens_at, p.closes_at, t)) r
  cross join lateral (
    select
      coalesce(bool_or(s.joined_at <= p.opens_at
        and (s.left_at is null or s.left_at >= p.ends_at)), false) as full_period,
      coalesce(bool_or(s.joined_at > p.opens_at and s.joined_at < p.ends_at
        and (s.left_at is null or s.left_at >= p.ends_at)), false) as joined_during
    from public.group_membership_spans s
    where s.group_id = g.group_id and s.user_id = member_id
  ) m
  order by p.opens_at;
$$;

-- TD-02 section 8.1, group goal streak. A goal with individual targets counts
-- members against its threshold; a collective-only goal checks its total.
create function private.group_goal_outcomes(g public.goals, zone text, t timestamptz)
returns table (
  period_date date, outcome text, provisional boolean,
  eligible integer, required numeric, actual numeric
)
language sql stable set search_path = ''
as $$
  select p.period_date,
    case
      when n.eligible = 0 then 'neutral'
      when n.actual >= n.required then 'success'
      when p.partial or p.truncated then 'neutral'
      when p.closes_at > t then 'pending'
      else 'fail'
    end,
    coalesce(n.eligible > 0, false) and n.actual >= n.required
      and not p.truncated and p.closes_at > t,
    n.eligible, n.required, n.actual
  from private.goal_periods(g, 'individual', zone, t) p
  cross join lateral (
    select count(*)::integer as eligible,
      ceil(count(*) * (private.goal_series_at(g.id, 'individual',
        greatest(p.opens_at, g.activated_at))).group_threshold / 100.0) as required,
      (count(*) filter (where r.met))::numeric as actual
    from private.eligible_members(g.group_id, p.opens_at, p.ends_at) e
    cross join lateral private.goal_member_progress(
      g, e.user_id, p.opens_at, p.ends_at, greatest(p.opens_at, g.activated_at)) r
  ) n
  where g.scope = 'shared' and g.participation <> 'collective'
  union all
  select p.period_date,
    case
      when n.total >= n.target then 'success'
      when p.partial or p.truncated then 'neutral'
      when p.closes_at > t then 'pending'
      else 'fail'
    end,
    n.total >= n.target and not p.truncated and p.closes_at > t,
    null::integer, n.target, n.total
  from private.goal_periods(g, 'collective', zone, t) p
  cross join lateral (
    select private.goal_collective_total(g, p.opens_at, p.ends_at, null) as total,
      private.goal_collective_target(g, greatest(p.opens_at, g.activated_at)) as target
  ) n
  where g.scope = 'shared' and g.participation = 'collective'
  order by 1;
$$;

-- Corrections --------------------------------------------------------------------

-- TD-01 section 7.3: every window containing the record is open and unachieved.
create function private.activity_correctable(a public.goal_activity, zone text, t timestamptz)
returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  g public.goals;
  campaign public.goals;
  ends timestamptz;
begin
  select * into strict g from public.goals where id = a.goal_id;
  if g.archived_at is not null then
    return false;
  end if;

  if g.rhythm = 'one_time' then
    ends := private.goal_deadline_at(g, zone);
    if (ends is null or a.occurred_at < ends) and (t >= ends or exists (
      select 1 from public.goal_member_achievements h
      where h.goal_id = g.id and h.user_id = a.user_id
    )) then
      return false;
    end if;
  elsif g.rhythm is not null then
    if exists (
      select 1 from private.timeline_period_at(g.rhythm, g.anchor_date, null, zone, a.occurred_at) p
      where p.closes_at <= t
    ) then
      return false;
    end if;
  end if;

  if g.collective_rhythm = 'one_time' then
    ends := private.goal_deadline_at(g, zone);
    if (ends is null or a.occurred_at < ends)
        and (g.achieved_at is null or a.occurred_at <= g.achieved_at)
        and (g.achieved_at is not null or t >= ends) then
      return false;
    end if;
  elsif g.collective_rhythm is not null then
    if exists (
      select 1 from private.timeline_period_at(
        g.collective_rhythm, g.anchor_date, null, zone, a.occurred_at) p
      where p.closes_at <= t
    ) then
      return false;
    end if;
  end if;

  for campaign in select * from public.goals c where c.source_goal_id = g.id loop
    ends := private.goal_deadline_at(campaign, zone);
    if a.occurred_at >= campaign.activated_at
        and (ends is null or a.occurred_at < ends)
        and (campaign.achieved_at is null or a.occurred_at <= campaign.achieved_at)
        and (campaign.archived_at is null or a.occurred_at < campaign.archived_at)
        and (campaign.achieved_at is not null or campaign.archived_at is not null or t >= ends) then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

-- Grants -------------------------------------------------------------------------

do $$
declare
  signature regprocedure;
begin
  foreach signature in array array[
    'private.is_quantity(numeric)',
    'private.is_valid_target(text, text, text, numeric)',
    'private.goal_widget_keys()',
    'private.goal_widget_compatible(jsonb, text)',
    'private.default_goal_widgets(jsonb)',
    'private.normalize_goal_definition(jsonb, jsonb)',
    'private.goal_prompt(public.goals)',
    'private.goal_deadline_at(public.goals, text)',
    'private.goal_window_at(public.goals, text, text, timestamptz)',
    'private.goal_is_open(public.goals, text, timestamptz)',
    'private.goal_periods(public.goals, text, text, timestamptz)',
    'private.goal_series_at(uuid, text, timestamptz)',
    'private.goal_individual_target(public.goals, uuid, timestamptz)',
    'private.goal_collective_target(public.goals, timestamptz)',
    'private.goal_target_instant(public.goals, text, timestamptz, timestamptz, timestamptz)',
    'private.meets_target(text, text, numeric, numeric)',
    'private.goal_member_progress(public.goals, uuid, timestamptz, timestamptz, timestamptz)',
    'private.goal_source_id(public.goals)',
    'private.goal_contributions(public.goals, timestamptz, timestamptz, timestamptz)',
    'private.goal_collective_bounds(public.goals, text, timestamptz)',
    'private.goal_collective_total(public.goals, timestamptz, timestamptz, timestamptz)',
    'private.attain_individual(public.goals, uuid, uuid, text, timestamptz)',
    'private.attain_collective(uuid, text, timestamptz)',
    'private.personal_goal_outcomes(public.goals, uuid, text, timestamptz)',
    'private.group_goal_outcomes(public.goals, text, timestamptz)',
    'private.activity_correctable(public.goal_activity, text, timestamptz)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
  end loop;
end;
$$;

commit;
