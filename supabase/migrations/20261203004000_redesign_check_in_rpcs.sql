begin;

-- Redesign M5: configuration, check-in, community, and read RPCs.
-- Design: TD-01 section 6 and TD-02 sections 5, 10, 11 and 12.
--
-- Each public function is a thin security definer wrapper around a private
-- *_at function, so tests can supply the clock. Writes lock in this order:
-- the caller's membership row, then the groups row. The clock is read after
-- the last lock. Goals arrive in a later migration.

-- Configuration validation ---------------------------------------------------

create function private.is_integer_between(value jsonb, low integer, high integer)
returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if jsonb_typeof(value) is distinct from 'number' then
    return false;
  end if;
  return value::numeric = trunc(value::numeric) and value::numeric between low and high;
end;
$$;

create function private.config_error(path text, code text)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_array(jsonb_build_object('path', path, 'code', code));
$$;

-- Returns {config, errors}. config is complete and normalized when errors is
-- empty. The time zone is resolved separately because it never fails.
create function private.normalize_group_config(raw jsonb)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  widget_keys constant text[] := array[
    'participation_current', 'checkin_streak_personal', 'checkin_streak_group',
    'checkin_total_personal', 'checkin_total_group'
  ];
  errors jsonb := '[]';
  check_in jsonb := '{}';
  name_value text;
  description_value text := '';
  icon_value text := 'sprout';
  banner_value text := 'default';
  focus_value integer := 50;
  personal_value boolean := false;
  schedule_value text := 'daily';
  mask_value integer;
  mode_value text := 'quick';
  question_value text;
  threshold_value integer := 100;
  widgets_value text[] := array['participation_current'];
  requested_widgets text[];
  unknown_widgets text;
  key text;
begin
  if jsonb_typeof(raw) is distinct from 'object' then
    return jsonb_build_object('config', null, 'errors', private.config_error('', 'invalid_type'));
  end if;

  for key in select jsonb_object_keys(raw) loop
    if key <> all (array['name', 'description', 'icon_key', 'banner_key', 'banner_focus_y',
        'time_zone', 'personal_goals_allowed', 'check_in', 'goals']) then
      errors := errors || private.config_error(key, 'unknown_field');
    end if;
  end loop;

  if raw ->> 'name' is null then
    errors := errors || private.config_error('name', 'required');
  elsif jsonb_typeof(raw -> 'name') <> 'string' then
    errors := errors || private.config_error('name', 'invalid_type');
  else
    name_value := private.trim_name(raw ->> 'name');
    if char_length(name_value) not between 1 and 80 then
      errors := errors || private.config_error('name', 'invalid_length');
    end if;
  end if;

  if raw ->> 'description' is not null then
    if jsonb_typeof(raw -> 'description') <> 'string' then
      errors := errors || private.config_error('description', 'invalid_type');
    else
      description_value := private.trim_name(raw ->> 'description');
      if char_length(description_value) > 500 then
        errors := errors || private.config_error('description', 'invalid_length');
      end if;
    end if;
  end if;

  if raw ->> 'icon_key' is not null then
    icon_value := raw ->> 'icon_key';
    if jsonb_typeof(raw -> 'icon_key') <> 'string' or icon_value !~ '^[a-z0-9-]{1,40}$' then
      errors := errors || private.config_error('icon_key', 'invalid');
    end if;
  end if;

  if raw ->> 'banner_key' is not null then
    banner_value := raw ->> 'banner_key';
    if jsonb_typeof(raw -> 'banner_key') <> 'string' or banner_value !~ '^[a-z0-9-]{1,40}$' then
      errors := errors || private.config_error('banner_key', 'invalid');
    end if;
  end if;

  if raw ->> 'banner_focus_y' is not null then
    if private.is_integer_between(raw -> 'banner_focus_y', 0, 100) then
      focus_value := (raw ->> 'banner_focus_y')::numeric::integer;
    else
      errors := errors || private.config_error('banner_focus_y', 'out_of_range');
    end if;
  end if;

  if raw ->> 'personal_goals_allowed' is not null then
    if jsonb_typeof(raw -> 'personal_goals_allowed') = 'boolean' then
      personal_value := (raw ->> 'personal_goals_allowed')::boolean;
    else
      errors := errors || private.config_error('personal_goals_allowed', 'invalid_type');
    end if;
  end if;

  if raw ->> 'goals' is not null and raw -> 'goals' <> '[]'::jsonb then
    errors := errors || private.config_error('goals', 'goals_not_supported');
  end if;

  if raw ->> 'check_in' is not null then
    if jsonb_typeof(raw -> 'check_in') = 'object' then
      check_in := raw -> 'check_in';
    else
      errors := errors || private.config_error('check_in', 'invalid_type');
    end if;
  end if;

  for key in select jsonb_object_keys(check_in) loop
    if key <> all (array['schedule', 'weekday_mask', 'mode', 'question', 'group_threshold',
        'widgets']) then
      errors := errors || private.config_error('check_in.' || key, 'unknown_field');
    end if;
  end loop;

  if check_in ->> 'schedule' is not null then
    schedule_value := check_in ->> 'schedule';
    if schedule_value <> all (array['daily', 'weekly', 'weekdays']) then
      errors := errors || private.config_error('check_in.schedule', 'invalid');
    end if;
  end if;

  if schedule_value = 'weekdays' then
    if check_in ->> 'weekday_mask' is null then
      errors := errors || private.config_error('check_in.weekday_mask', 'required');
    elsif private.is_integer_between(check_in -> 'weekday_mask', 1, 127) then
      mask_value := (check_in ->> 'weekday_mask')::numeric::integer;
    else
      errors := errors || private.config_error('check_in.weekday_mask', 'out_of_range');
    end if;
  elsif check_in ->> 'weekday_mask' is not null then
    errors := errors || private.config_error('check_in.weekday_mask', 'not_applicable');
  end if;

  if check_in ->> 'mode' is not null then
    mode_value := check_in ->> 'mode';
    if mode_value <> all (array['quick', 'guided']) then
      errors := errors || private.config_error('check_in.mode', 'invalid');
    end if;
  end if;

  if check_in ->> 'question' is not null then
    if jsonb_typeof(check_in -> 'question') <> 'string' then
      errors := errors || private.config_error('check_in.question', 'invalid_type');
    else
      question_value := nullif(private.trim_name(check_in ->> 'question'), '');
      if char_length(question_value) > 300 then
        errors := errors || private.config_error('check_in.question', 'invalid_length');
      end if;
    end if;
  end if;
  if mode_value = 'guided' and question_value is null then
    errors := errors || private.config_error('check_in.question', 'question_required');
  end if;

  if check_in ->> 'group_threshold' is not null then
    if private.is_integer_between(check_in -> 'group_threshold', 1, 100) then
      threshold_value := (check_in ->> 'group_threshold')::numeric::integer;
    else
      errors := errors || private.config_error('check_in.group_threshold', 'out_of_range');
    end if;
  end if;

  if check_in ->> 'widgets' is not null then
    if jsonb_typeof(check_in -> 'widgets') <> 'array' then
      errors := errors || private.config_error('check_in.widgets', 'invalid_type');
    else
      requested_widgets := array(select jsonb_array_elements_text(check_in -> 'widgets'));
      select string_agg(distinct coalesce(w, 'null'), ',') into unknown_widgets
      from unnest(requested_widgets) w
      where w is null or w <> all (widget_keys);
      if unknown_widgets is not null then
        errors := errors
          || private.config_error('check_in.widgets', 'incompatible_widgets:' || unknown_widgets);
      end if;
      -- A set stored in one canonical order. An empty selection is allowed.
      widgets_value := array(
        select k from unnest(widget_keys) with ordinality as known(k, n)
        where k = any (requested_widgets) order by n
      );
    end if;
  end if;

  return jsonb_build_object(
    'errors', errors,
    'config', jsonb_build_object(
      'name', name_value,
      'description', description_value,
      'icon_key', icon_value,
      'banner_key', banner_value,
      'banner_focus_y', focus_value,
      'personal_goals_allowed', personal_value,
      'check_in', jsonb_build_object(
        'schedule', schedule_value,
        'weekday_mask', mask_value,
        'mode', mode_value,
        'question', question_value,
        'group_threshold', threshold_value,
        'widgets', to_jsonb(widgets_value)
      )
    )
  );
end;
$$;

create function private.is_named_time_zone(zone text)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from pg_catalog.pg_timezone_names
    where name = zone and name not like 'posix/%' and name not like 'right/%'
  );
$$;

create function public.validate_group_config(config jsonb)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  errors jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in to configure a group.' using errcode = '42501';
  end if;
  errors := private.normalize_group_config(config) -> 'errors';
  return jsonb_build_object('valid', errors = '[]'::jsonb, 'errors', errors);
end;
$$;

-- Shared views ---------------------------------------------------------------

create function private.check_in_version_view(v public.group_check_in_versions)
returns jsonb
language sql stable set search_path = ''
as $$
  select case when v.group_id is null then null else jsonb_build_object(
    'version', v.version,
    'effective_from', v.effective_from,
    'activated_at', v.activated_at,
    'schedule', v.schedule,
    'weekday_mask', v.weekday_mask,
    'mode', v.mode,
    'group_threshold', v.group_threshold
  ) end;
$$;

create function private.pending_check_in_version(target_group_id uuid, t timestamptz)
returns public.group_check_in_versions
language sql stable set search_path = ''
as $$
  select v.* from public.group_check_in_versions v
  where v.group_id = target_group_id and v.effective_from > t
  order by v.effective_from
  limit 1;
$$;

create function private.group_config_view(target_group_id uuid, t timestamptz)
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
    )
  )
  from public.groups g
  where g.id = target_group_id;
$$;

create function private.post_view(post public.community_posts, viewer_id uuid)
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

create function private.author_name_for(target_user_id uuid)
returns text
language sql stable set search_path = ''
as $$
  select coalesce(
    (select p.display_name from public.profiles p where p.id = target_user_id),
    'Group member'
  );
$$;

-- Configuration writes -------------------------------------------------------

create function private.create_group_with_config_at(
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

create function private.update_group_settings_at(
  target_group_id uuid, expected_revision integer, patch jsonb, at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  grp public.groups;
  current_version public.group_check_in_versions;
  pending_version public.group_check_in_versions;
  effective_version public.group_check_in_versions;
  has_pending boolean;
  stored jsonb;
  merged jsonb;
  merged_check_in jsonb;
  patch_check_in jsonb;
  normalized jsonb;
  settings jsonb;
  check_in jsonb;
  new_schedule text;
  new_mask smallint;
  new_mode text;
  new_threshold smallint;
  open_closes_at timestamptz;
  boundary timestamptz;
  t timestamptz;
begin
  perform 1 from public.group_members
  where group_id = target_group_id and user_id = auth.uid() and role = 'owner'
  for share;
  if not found then
    raise exception 'Only the group owner can change group settings.' using errcode = '42501';
  end if;
  select * into strict grp from public.groups where id = target_group_id for no key update;
  t := coalesce(at_time, clock_timestamp());

  if jsonb_typeof(patch) is distinct from 'object' then
    raise exception 'Include the settings to change.' using errcode = '22023', detail = 'invalid_patch';
  end if;
  if patch ? 'time_zone' then
    raise exception 'A group keeps the time zone it was created with.'
      using errcode = '22023', detail = 'time_zone_immutable';
  end if;
  if patch ? 'goals' then
    raise exception 'Goals are not part of group settings.'
      using errcode = '22023', detail = 'unknown_field';
  end if;
  -- As in the retry contract, null means not provided rather than "reset".
  patch := jsonb_strip_nulls(patch);
  if patch ? 'check_in' and jsonb_typeof(patch -> 'check_in') <> 'object' then
    raise exception 'Review the group settings.' using errcode = '22023', detail = 'invalid_type';
  end if;
  patch_check_in := coalesce(patch -> 'check_in', '{}'::jsonb);

  current_version := private.check_in_version_at(target_group_id, t);
  pending_version := private.pending_check_in_version(target_group_id, t);
  has_pending := pending_version.group_id is not null;
  effective_version := case when has_pending then pending_version else current_version end;

  -- The settings the owner would see once any pending change starts. The
  -- placeholder question of a quick group is not an owner's question.
  stored := jsonb_build_object(
    'name', grp.name,
    'description', grp.description,
    'icon_key', grp.icon_key,
    'banner_key', grp.banner_key,
    'banner_focus_y', grp.banner_focus_y,
    'personal_goals_allowed', grp.personal_goals_allowed,
    'check_in', jsonb_build_object(
      'schedule', effective_version.schedule,
      'weekday_mask', effective_version.weekday_mask,
      'mode', effective_version.mode,
      'question', case
        when effective_version.mode = 'quick'
          and grp.check_in_prompt = 'Share how you are doing with your goals.' then null
        else grp.check_in_prompt
      end,
      'group_threshold', effective_version.group_threshold,
      'widgets', to_jsonb(grp.check_in_widgets)
    )
  );
  merged_check_in := (stored -> 'check_in') || patch_check_in;
  if patch_check_in ->> 'schedule' is not null and patch_check_in ->> 'schedule' <> 'weekdays'
      and not patch_check_in ? 'weekday_mask' then
    merged_check_in := merged_check_in || '{"weekday_mask": null}';
  end if;
  merged := stored || (patch - 'check_in') || jsonb_build_object('check_in', merged_check_in);

  normalized := private.normalize_group_config(merged);
  if normalized -> 'errors' <> '[]'::jsonb then
    raise exception 'Review the group settings.'
      using errcode = '22023',
        detail = normalized -> 'errors' -> 0 ->> 'code',
        hint = (normalized -> 'errors')::text;
  end if;
  settings := normalized -> 'config';
  check_in := settings -> 'check_in';

  -- Values already stored or pending: succeed without writing, even when the
  -- revision is stale, so a lost response can be retried.
  if settings = private.normalize_group_config(stored) -> 'config' then
    return private.group_config_view(target_group_id, t);
  end if;
  if expected_revision is distinct from grp.config_revision then
    raise exception 'The group settings have changed. Refresh them before saving again.'
      using errcode = 'PT409', detail = 'config_changed';
  end if;

  update public.groups g
  set name = settings ->> 'name',
      description = settings ->> 'description',
      icon_key = settings ->> 'icon_key',
      banner_key = settings ->> 'banner_key',
      banner_focus_y = (settings ->> 'banner_focus_y')::smallint,
      personal_goals_allowed = (settings ->> 'personal_goals_allowed')::boolean,
      check_in_prompt = coalesce(check_in ->> 'question', g.check_in_prompt),
      check_in_widgets = array(select jsonb_array_elements_text(check_in -> 'widgets')),
      config_revision = g.config_revision + 1
  where g.id = target_group_id;

  new_schedule := check_in ->> 'schedule';
  new_mask := (check_in ->> 'weekday_mask')::smallint;
  new_mode := check_in ->> 'mode';
  new_threshold := (check_in ->> 'group_threshold')::smallint;

  -- Schedule, mode, and threshold start at a future boundary. An unchanged
  -- pending version keeps its original start.
  if (new_schedule, new_mask, new_mode, new_threshold) is distinct from
      (effective_version.schedule, effective_version.weekday_mask, effective_version.mode,
        effective_version.group_threshold) then
    delete from public.group_check_in_versions v
    where v.group_id = target_group_id and v.effective_from > t;

    if (new_schedule, new_mask, new_mode, new_threshold) is distinct from
        (current_version.schedule, current_version.weekday_mask, current_version.mode,
          current_version.group_threshold) then
      select p.closes_at into open_closes_at
      from private.check_in_period_at(target_group_id, t) p;
      boundary := private.next_check_in_boundary(new_schedule, grp.time_zone,
        greatest(coalesce(open_closes_at, t),
          current_version.effective_from + interval '1 microsecond'));
      insert into public.group_check_in_versions (
        group_id, version, effective_from, activated_at, schedule, weekday_mask, mode,
        group_threshold, created_by, created_at
      ) values (
        target_group_id, current_version.version + 1, boundary, boundary, new_schedule,
        new_mask, new_mode, new_threshold, auth.uid(), t
      );
    end if;
  end if;

  return private.group_config_view(target_group_id, t);
end;
$$;

-- Check-in and community writes ----------------------------------------------

create function private.check_in_result(
  target_group_id uuid, target_user_id uuid, target_period_date date
)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'period_date', c.period_date,
    'credited', true,
    'source', c.source,
    'credited_at', c.credited_at,
    'answer', (
      select private.post_view(p, target_user_id) from public.community_posts p
      where p.group_id = target_group_id and p.author_id = target_user_id
        and p.kind = 'check_in_answer' and p.period_date = target_period_date
    )
  )
  from public.check_in_credits c
  where c.group_id = target_group_id and c.user_id = target_user_id
    and c.period_date = target_period_date;
$$;

create function private.check_in_at(
  target_group_id uuid, request_id uuid, expected_period_date date, answer text,
  expected_question text, at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  normalized_answer text := nullif(private.trim_name(answer), '');
  grp public.groups;
  period record;
  existing public.community_posts;
  prior_date date;
  t timestamptz;
begin
  perform 1 from public.group_members
  where group_id = target_group_id and user_id = caller_id for key share;
  if not found then
    raise exception 'You must belong to this group to check in.' using errcode = '42501';
  end if;
  select * into strict grp from public.groups where id = target_group_id for share;
  t := coalesce(at_time, clock_timestamp());
  if request_id is null or expected_period_date is null then
    raise exception 'Include the request and the check-in period shown.'
      using errcode = '22023', detail = 'invalid_request';
  end if;

  -- A committed retry still succeeds after its period or question changes.
  select * into existing from public.community_posts where id = request_id;
  if found then
    if existing.kind = 'check_in_answer' and existing.group_id = target_group_id
        and existing.author_id = caller_id and existing.body = normalized_answer
        and existing.prompt = expected_question
        and existing.period_date = expected_period_date then
      return private.check_in_result(target_group_id, caller_id, existing.period_date);
    end if;
    raise exception 'This check-in request was already used.'
      using errcode = 'PT409', detail = 'request_reused';
  end if;
  select c.period_date into prior_date from public.check_in_credits c
  where c.group_id = target_group_id and c.user_id = caller_id
    and c.source = 'check_in' and c.source_id = request_id;
  if found then
    if normalized_answer is null and prior_date = expected_period_date then
      return private.check_in_result(target_group_id, caller_id, prior_date);
    end if;
    raise exception 'This check-in request was already used.'
      using errcode = 'PT409', detail = 'request_reused';
  end if;

  select * into period from private.check_in_period_at(target_group_id, t);
  if not found then
    raise exception 'No check-in is expected right now.'
      using errcode = 'PT409', detail = 'no_open_period';
  end if;
  if period.period_date <> expected_period_date then
    raise exception 'The check-in period has changed. Refresh and review the current one.'
      using errcode = 'PT409', detail = 'period_changed';
  end if;

  if period.mode = 'quick' then
    if normalized_answer is not null then
      raise exception 'This check-in does not take a written answer.'
        using errcode = '22023', detail = 'answer_not_accepted';
    end if;
    -- A member already credited by another action succeeds and stores nothing.
    perform private.grant_credit(target_group_id, caller_id, 'check_in', request_id, t);
  else
    if normalized_answer is null then
      raise exception 'Answer the question to check in.'
        using errcode = '22023', detail = 'answer_required';
    end if;
    if char_length(normalized_answer) > 1000 then
      raise exception 'Use at most 1,000 characters.'
        using errcode = '22023', detail = 'invalid_answer';
    end if;
    if expected_question is distinct from grp.check_in_prompt then
      raise exception 'The check-in question has changed. Refresh and review it before posting.'
        using errcode = 'PT409', detail = 'question_changed';
    end if;
    insert into public.community_posts (
      id, group_id, kind, author_id, author_name, body, prompt, period_date, created_at
    ) values (
      request_id, target_group_id, 'check_in_answer', caller_id,
      private.author_name_for(caller_id), normalized_answer, grp.check_in_prompt,
      period.period_date, t
    )
    on conflict do nothing;
    if not found then
      -- Either this request committed while we waited, or another answer did.
      select * into existing from public.community_posts where id = request_id;
      if not found then
        raise exception 'You already answered this check-in.'
          using errcode = 'PT409', detail = 'already_answered';
      end if;
      if existing.group_id <> target_group_id or existing.author_id is distinct from caller_id
          or existing.body is distinct from normalized_answer
          or existing.period_date is distinct from period.period_date
          or existing.prompt is distinct from expected_question then
        raise exception 'This check-in request was already used.'
          using errcode = 'PT409', detail = 'request_reused';
      end if;
    end if;
    perform private.grant_credit(target_group_id, caller_id, 'check_in_answer', request_id, t);
  end if;

  return private.check_in_result(target_group_id, caller_id, period.period_date);
end;
$$;

create function private.create_post_at(
  target_group_id uuid, request_id uuid, body text, parent_id uuid,
  at_time timestamptz default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
#variable_conflict use_variable
declare
  caller_id uuid := auth.uid();
  normalized_body text := private.trim_name(body);
  post_kind text := case when parent_id is null then 'post' else 'reply' end;
  result public.community_posts;
  t timestamptz;
begin
  perform 1 from public.group_members m
  where m.group_id = target_group_id and m.user_id = caller_id for key share;
  if not found then
    raise exception 'You must belong to this group to post.' using errcode = '42501';
  end if;
  perform 1 from public.groups g where g.id = target_group_id for share;
  t := coalesce(at_time, clock_timestamp());
  if request_id is null then
    raise exception 'A request ID is required.' using errcode = '22023', detail = 'invalid_request';
  end if;

  select * into result from public.community_posts p where p.id = request_id;
  if not found then
    if normalized_body is null or char_length(normalized_body) not between 1 and 2000 then
      raise exception 'Write between 1 and 2,000 characters.'
        using errcode = '22023', detail = 'invalid_body';
    end if;
    if parent_id is not null and not exists (
      select 1 from public.community_posts p
      where p.id = parent_id and p.group_id = target_group_id and p.kind <> 'reply'
    ) then
      raise exception 'Reply to a post in this group.'
        using errcode = '22023', detail = 'invalid_parent';
    end if;
    insert into public.community_posts (
      id, group_id, kind, author_id, author_name, parent_id, body, created_at
    ) values (
      request_id, target_group_id, post_kind, caller_id,
      private.author_name_for(caller_id), parent_id, normalized_body, t
    )
    on conflict (id) do nothing
    returning * into result;
    if found then
      perform private.grant_credit(target_group_id, caller_id, post_kind, request_id, t);
    else
      select * into result from public.community_posts p where p.id = request_id;
    end if;
  end if;

  if result.group_id <> target_group_id or result.author_id is distinct from caller_id
      or result.kind <> post_kind or result.parent_id is distinct from parent_id
      or result.body is distinct from normalized_body then
    raise exception 'This post request was already used.'
      using errcode = 'PT409', detail = 'request_reused';
  end if;

  return private.post_view(result, caller_id);
end;
$$;

create function private.set_reaction_at(
  target_post_id uuid, reaction_kind text, active boolean
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  -- A missing post and another group's post are indistinguishable.
  perform 1 from public.group_members m
  where m.user_id = caller_id
    and m.group_id = (select p.group_id from public.community_posts p where p.id = target_post_id)
  for key share;
  if not found then
    raise exception 'You must belong to this group to react.' using errcode = '42501';
  end if;
  if reaction_kind is distinct from 'encourage' or active is null then
    raise exception 'Choose a supported reaction.'
      using errcode = '22023', detail = 'invalid_reaction';
  end if;

  if active then
    insert into public.community_reactions (post_id, user_id, kind)
    values (target_post_id, caller_id, reaction_kind)
    on conflict do nothing;
  else
    delete from public.community_reactions r
    where r.post_id = target_post_id and r.user_id = caller_id and r.kind = reaction_kind;
  end if;

  return jsonb_build_object(
    'post_id', target_post_id,
    'kind', reaction_kind,
    'active', active,
    'count', (select count(*) from public.community_reactions r
      where r.post_id = target_post_id and r.kind = reaction_kind)
  );
end;
$$;

create function private.pin_post_at(target_post_id uuid, at_time timestamptz default null)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  post public.community_posts;
  zone text;
  today date;
  pin public.community_pins;
  t timestamptz;
begin
  select * into post from public.community_posts p where p.id = target_post_id;
  perform 1 from public.group_members m
  where m.group_id = post.group_id and m.user_id = caller_id and m.role = 'owner'
  for share;
  if not found then
    raise exception 'Only the group owner can pin a discussion.' using errcode = '42501';
  end if;
  select g.time_zone into strict zone from public.groups g where g.id = post.group_id for share;
  t := coalesce(at_time, clock_timestamp());
  if post.kind = 'reply' then
    raise exception 'Pin a top-level post.' using errcode = '22023', detail = 'invalid_post';
  end if;
  today := private.local_date_of(t, zone);

  insert into public.community_pins as existing (
    group_id, local_date, post_id, expires_at, pinned_by, pinned_at
  ) values (
    post.group_id, today, post.id, private.local_day_start(today + 1, zone), caller_id, t
  )
  on conflict (group_id, local_date) do update
    set post_id = excluded.post_id, expires_at = excluded.expires_at,
        pinned_by = excluded.pinned_by, pinned_at = excluded.pinned_at
    where existing.post_id <> excluded.post_id;

  select * into pin from public.community_pins p
  where p.group_id = post.group_id and p.local_date = today;
  return jsonb_build_object(
    'post_id', pin.post_id, 'local_date', pin.local_date, 'expires_at', pin.expires_at
  );
end;
$$;

create function private.unpin_post_at(target_group_id uuid, at_time timestamptz default null)
returns boolean
language plpgsql set search_path = ''
as $$
declare
  zone text;
  t timestamptz;
begin
  perform 1 from public.group_members m
  where m.group_id = target_group_id and m.user_id = auth.uid() and m.role = 'owner'
  for share;
  if not found then
    raise exception 'Only the group owner can unpin a discussion.' using errcode = '42501';
  end if;
  select g.time_zone into strict zone from public.groups g where g.id = target_group_id for share;
  t := coalesce(at_time, clock_timestamp());
  delete from public.community_pins p
  where p.group_id = target_group_id and p.local_date = private.local_date_of(t, zone);
  return true;
end;
$$;

-- Reads ----------------------------------------------------------------------
-- Reads take clock_timestamp(), which is never earlier than an activation their
-- snapshot can see. statement_timestamp() can be.

create function private.check_in_widget_view(
  grp public.groups, widget text, viewer_id uuid, t timestamptz
)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  period record;
  result jsonb;
begin
  select * into period from private.check_in_period_at(grp.id, t);

  if widget = 'participation_current' then
    with members as (
      select m.user_id, m.role, m.joined_at,
        e.user_id is not null as expected,
        c.user_id is not null as credited
      from public.group_members m
      left join private.eligible_members(grp.id, period.opens_at, period.closes_at) e
        on e.user_id = m.user_id
      left join public.check_in_credits c on c.group_id = m.group_id
        and c.user_id = m.user_id and c.period_date = period.period_date
      where m.group_id = grp.id
    )
    select jsonb_build_object(
      'period_date', period.period_date,
      'eligible', count(*) filter (where members.expected),
      'credited', count(*) filter (where members.expected and members.credited),
      'members', coalesce(jsonb_agg(jsonb_build_object(
          'display_name', p.display_name,
          'is_you', members.user_id = viewer_id,
          'expected', members.expected,
          'credited', members.credited
        ) order by (members.role = 'owner') desc, members.joined_at, members.user_id), '[]'::jsonb)
    ) into result
    from members
    left join public.profiles p on p.id = members.user_id;

  elsif widget = 'checkin_streak_personal' then
    with outcomes as materialized (
      select * from private.personal_check_in_outcomes(grp.id, viewer_id, t)
    )
    select jsonb_build_object(
      'current', s.current_streak,
      'longest', s.longest_streak,
      'today', (select jsonb_build_object('outcome', o.outcome) from outcomes o
        where o.period_date = period.period_date)
    ) into result
    from private.streak_summary(
      array(select o.outcome from outcomes o order by o.period_date)) s;

  elsif widget = 'checkin_streak_group' then
    with outcomes as materialized (
      select * from private.group_check_in_outcomes(grp.id, t)
    )
    select jsonb_build_object(
      'current', s.current_streak,
      'longest', s.longest_streak,
      'threshold', (private.check_in_version_at(grp.id, t)).group_threshold,
      'today', (select jsonb_build_object(
          'outcome', o.outcome, 'provisional', o.provisional,
          'eligible', o.eligible, 'required', o.required, 'actual', o.actual)
        from outcomes o where o.period_date = period.period_date)
    ) into result
    from private.streak_summary(
      array(select o.outcome from outcomes o order by o.period_date)) s;

  elsif widget in ('checkin_total_personal', 'checkin_total_group') then
    select jsonb_build_object('total', count(*)) into result
    from public.check_in_credits c
    where c.group_id = grp.id
      and (widget = 'checkin_total_group' or c.user_id = viewer_id);
  end if;

  return result;
end;
$$;

create function private.get_group_page_at(target_group_id uuid, at_time timestamptz default null)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  viewer_id uuid := auth.uid();
  viewer_role text;
  grp public.groups;
  t timestamptz := coalesce(at_time, clock_timestamp());
  today date;
  version public.group_check_in_versions;
  pending public.group_check_in_versions;
  period record;
  has_period boolean;
  is_credited boolean;
  has_answered boolean;
  next_opens_at timestamptz;
  widgets jsonb := '{}';
  widget text;
  pin jsonb;
begin
  select m.role into viewer_role from public.group_members m
  where m.group_id = target_group_id and m.user_id = viewer_id;
  if not found then
    raise exception 'You must belong to this group to view it.' using errcode = '42501';
  end if;
  select * into strict grp from public.groups g where g.id = target_group_id;
  today := private.local_date_of(t, grp.time_zone);
  version := private.check_in_version_at(grp.id, t);
  pending := private.pending_check_in_version(grp.id, t);
  select * into period from private.check_in_period_at(grp.id, t);
  has_period := found;

  is_credited := exists (
    select 1 from public.check_in_credits c
    where c.group_id = grp.id and c.user_id = viewer_id and c.period_date = period.period_date
  );
  has_answered := exists (
    select 1 from public.community_posts p
    where p.group_id = grp.id and p.author_id = viewer_id and p.kind = 'check_in_answer'
      and p.period_date = period.period_date
  );
  if not has_period then
    -- A selected-weekday schedule always opens again within a week.
    select p.opens_at into next_opens_at
    from private.check_in_periods(grp.id, today, today + 14) p
    where p.opens_at > t order by p.opens_at limit 1;
  end if;

  foreach widget in array grp.check_in_widgets loop
    widgets := widgets || jsonb_build_object(
      widget, private.check_in_widget_view(grp, widget, viewer_id, t));
  end loop;

  select jsonb_build_object(
    'post', private.post_view(p, viewer_id),
    'local_date', n.local_date,
    'expires_at', n.expires_at
  ) into pin
  from public.community_pins n
  join public.community_posts p on p.id = n.post_id
  where n.group_id = grp.id and n.local_date = today and n.expires_at > t;

  return jsonb_build_object(
    'server_now', t,
    'time_zone', grp.time_zone,
    'today', today,
    'group', jsonb_build_object(
      'id', grp.id,
      'name', grp.name,
      'description', grp.description,
      'icon_key', grp.icon_key,
      'banner_key', grp.banner_key,
      'banner_focus_y', grp.banner_focus_y,
      'member_count', (select count(*) from public.group_members m where m.group_id = grp.id)
    ),
    'viewer', jsonb_build_object(
      'role', viewer_role,
      'can_manage', viewer_role = 'owner',
      'can_create_personal_goal', grp.personal_goals_allowed
    ),
    'check_in', jsonb_build_object(
      'schedule', version.schedule,
      'weekday_mask', version.weekday_mask,
      'mode', version.mode,
      'question', case when version.mode = 'guided' then grp.check_in_prompt end,
      'period', case when has_period then jsonb_build_object(
        'date', period.period_date, 'opens_at', period.opens_at,
        'closes_at', period.closes_at, 'partial', period.partial) end,
      'next_opens_at', next_opens_at,
      'me', jsonb_build_object(
        'credited', is_credited,
        'answer_required', has_period and version.mode = 'guided' and not has_answered,
        'answered', has_answered
      ),
      'pending_change', private.check_in_version_view(pending),
      'widgets', widgets
    ),
    'goals', '[]'::jsonb,
    'personal_goals', '[]'::jsonb,
    'pin', pin,
    'revisions', jsonb_build_object('config_revision', grp.config_revision)
  );
end;
$$;

create function public.get_group_config(group_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' set timezone = 'UTC'
as $$
#variable_conflict use_variable
begin
  if not exists (
    select 1 from public.group_members m
    where m.group_id = group_id and m.user_id = auth.uid() and m.role = 'owner'
  ) then
    raise exception 'Only the group owner can view group settings.' using errcode = '42501';
  end if;
  return private.group_config_view(group_id, clock_timestamp());
end;
$$;

-- Newest first. Legacy check-ins appear as read-only items without credit.
create function public.get_community_feed(
  group_id uuid, before_created_at timestamptz default null, before_id uuid default null,
  page_size integer default 20
)
returns jsonb
language plpgsql stable security definer set search_path = '' set timezone = 'UTC'
as $$
#variable_conflict use_variable
declare
  viewer_id uuid := auth.uid();
  result jsonb;
begin
  if not exists (
    select 1 from public.group_members m
    where m.group_id = group_id and m.user_id = viewer_id
  ) then
    raise exception 'You must belong to this group to view its community.' using errcode = '42501';
  end if;
  if page_size is null or page_size not between 1 and 50
      or (before_created_at is null) <> (before_id is null) then
    raise exception 'Choose a page of 1 to 50 items with a complete cursor.'
      using errcode = '22023', detail = 'invalid_page';
  end if;

  with candidates as (
    (select p.created_at, p.id, false as legacy
     from public.community_posts p
     where p.group_id = group_id and p.parent_id is null
       and (before_id is null or (p.created_at, p.id) < (before_created_at, before_id))
     order by p.created_at desc, p.id desc
     limit page_size + 1)
    union all
    (select c.created_at, c.id, true
     from public.check_ins c
     where c.group_id = group_id
       and (before_id is null or (c.created_at, c.id) < (before_created_at, before_id))
     order by c.created_at desc, c.id desc
     limit page_size + 1)
  ), ranked as (
    select candidates.*,
      row_number() over (order by candidates.created_at desc, candidates.id desc) as n
    from candidates
  ), page as (
    select * from ranked where ranked.n <= page_size
  )
  select jsonb_build_object(
    'items', coalesce(jsonb_agg(
      case when page.legacy then (
        select jsonb_build_object(
          'id', c.id,
          'type', 'legacy_check_in',
          'author_name', c.author_name,
          'author_is_you', c.user_id = viewer_id,
          'status', c.status,
          'body', c.note,
          'prompt', c.prompt,
          'weekly_period', private.weekly_period_snapshot(
            c.weekly_opens_at, c.weekly_closes_at, c.weekly_time_zone),
          'created_at', c.created_at
        )
        from public.check_ins c where c.id = page.id
      ) else (
        select private.post_view(p, viewer_id) || jsonb_build_object('replies', (
          select coalesce(jsonb_agg(private.post_view(r, viewer_id)
            order by r.created_at, r.id), '[]'::jsonb)
          from public.community_posts r where r.parent_id = p.id
        ))
        from public.community_posts p where p.id = page.id
      ) end
      order by page.n), '[]'::jsonb),
    'next_cursor', case when (select count(*) from ranked) > page_size then (
      select jsonb_build_object('created_at', l.created_at, 'id', l.id)
      from page l order by l.n desc limit 1
    ) end
  ) into result
  from page;

  return result;
end;
$$;

create function private.get_my_groups_overview_at(at_time timestamptz default null)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  viewer_id uuid := auth.uid();
  t timestamptz := coalesce(at_time, clock_timestamp());
  result jsonb;
begin
  if viewer_id is null then
    raise exception 'Sign in to view your groups.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'group_id', g.id,
      'name', g.name,
      'icon_key', g.icon_key,
      'role', mine.role,
      'time_zone', g.time_zone,
      'member_count', (select count(*) from public.group_members m where m.group_id = g.id),
      'check_in', jsonb_build_object(
        'period', case when p.period_date is not null then jsonb_build_object(
          'date', p.period_date, 'opens_at', p.opens_at, 'closes_at', p.closes_at) end,
        'credited', exists (
          select 1 from public.check_in_credits c
          where c.group_id = g.id and c.user_id = viewer_id and c.period_date = p.period_date
        ),
        'eligible', n.eligible,
        'credited_count', n.credited
      )
    ) order by mine.joined_at, g.id), '[]'::jsonb) into result
  from public.group_members mine
  join public.groups g on g.id = mine.group_id
  left join lateral private.check_in_period_at(g.id, t) p on true
  cross join lateral (
    select count(*) as eligible, count(c.user_id) as credited
    from private.eligible_members(g.id, p.opens_at, p.closes_at) e
    left join public.check_in_credits c
      on c.group_id = g.id and c.user_id = e.user_id and c.period_date = p.period_date
  ) n
  where mine.user_id = viewer_id;

  return result;
end;
$$;

-- Public wrappers ------------------------------------------------------------

create function public.create_group_with_config(group_id uuid, config jsonb)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.create_group_with_config_at($1, $2) $$;

create function public.update_group_settings(group_id uuid, expected_revision integer, patch jsonb)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.update_group_settings_at($1, $2, $3) $$;

create function public.check_in(
  group_id uuid, request_id uuid, expected_period_date date, answer text default null,
  expected_question text default null
)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.check_in_at($1, $2, $3, $4, $5) $$;

create function public.create_post(
  group_id uuid, request_id uuid, body text, parent_id uuid default null
)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.create_post_at($1, $2, $3, $4) $$;

create function public.set_reaction(post_id uuid, kind text, active boolean)
returns jsonb
language sql security definer set search_path = ''
as $$ select private.set_reaction_at($1, $2, $3) $$;

create function public.pin_post(post_id uuid)
returns jsonb
language sql security definer set search_path = '' set timezone = 'UTC'
as $$ select private.pin_post_at($1) $$;

create function public.unpin_post(group_id uuid)
returns boolean
language sql security definer set search_path = ''
as $$ select private.unpin_post_at($1) $$;

create function public.get_group_page(group_id uuid)
returns jsonb
language sql stable security definer set search_path = '' set timezone = 'UTC'
as $$ select private.get_group_page_at($1) $$;

create function public.get_my_groups_overview()
returns jsonb
language sql stable security definer set search_path = '' set timezone = 'UTC'
as $$ select private.get_my_groups_overview_at() $$;

-- Grants ----------------------------------------------------------------------

do $$
declare
  signature regprocedure;
begin
  foreach signature in array array[
    'private.is_integer_between(jsonb, integer, integer)',
    'private.config_error(text, text)',
    'private.normalize_group_config(jsonb)',
    'private.is_named_time_zone(text)',
    'private.check_in_version_view(public.group_check_in_versions)',
    'private.pending_check_in_version(uuid, timestamptz)',
    'private.group_config_view(uuid, timestamptz)',
    'private.post_view(public.community_posts, uuid)',
    'private.author_name_for(uuid)',
    'private.create_group_with_config_at(uuid, jsonb, timestamptz)',
    'private.update_group_settings_at(uuid, integer, jsonb, timestamptz)',
    'private.check_in_result(uuid, uuid, date)',
    'private.check_in_at(uuid, uuid, date, text, text, timestamptz)',
    'private.create_post_at(uuid, uuid, text, uuid, timestamptz)',
    'private.set_reaction_at(uuid, text, boolean)',
    'private.pin_post_at(uuid, timestamptz)',
    'private.unpin_post_at(uuid, timestamptz)',
    'private.check_in_widget_view(public.groups, text, uuid, timestamptz)',
    'private.get_group_page_at(uuid, timestamptz)',
    'private.get_my_groups_overview_at(timestamptz)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
  end loop;

  foreach signature in array array[
    'public.validate_group_config(jsonb)',
    'public.create_group_with_config(uuid, jsonb)',
    'public.update_group_settings(uuid, integer, jsonb)',
    'public.get_group_config(uuid)',
    'public.check_in(uuid, uuid, date, text, text)',
    'public.create_post(uuid, uuid, text, uuid)',
    'public.set_reaction(uuid, text, boolean)',
    'public.pin_post(uuid)',
    'public.unpin_post(uuid)',
    'public.get_group_page(uuid)',
    'public.get_community_feed(uuid, timestamptz, uuid, integer)',
    'public.get_my_groups_overview()'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end;
$$;

commit;
