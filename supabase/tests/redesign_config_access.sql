-- Configured creation, settings authority and validation (TD-01 sections 5 and 6).
-- Users: 1 owner, 2 member, 3 outsider, 4 former member.
begin;
select test.users(1, 2, 3, 4);

set local role authenticated;
select test.sign_in(test.id(1));
do $$
declare
  result jsonb;
  page jsonb;
  config jsonb;
begin
  assert (public.validate_group_config('{"name":"Seek First"}') ->> 'valid')::boolean;
  result := public.validate_group_config(jsonb_build_object(
    'name', '  ', 'description', repeat('x', 501), 'icon_key', 'Not OK', 'banner_focus_y', 101,
    'personal_goals_allowed', 'yes', 'surprise', 1, 'goals', '[{}]'::jsonb,
    'check_in', jsonb_build_object('schedule', 'weekdays', 'mode', 'guided',
      'group_threshold', 0, 'widgets', '["participation_current","goal_streak_group"]'::jsonb)));
  assert not (result ->> 'valid')::boolean;
  assert (
    select count(*) = 15 from jsonb_array_elements(result -> 'errors') e
    where (e ->> 'path', e ->> 'code') in (
      ('name', 'invalid_length'), ('description', 'invalid_length'), ('icon_key', 'invalid'),
      ('banner_focus_y', 'out_of_range'), ('personal_goals_allowed', 'invalid_type'),
      ('surprise', 'unknown_field'), ('goals.0.id', 'required'), ('goals.0.name', 'required'),
      ('goals.0.method', 'required'), ('goals.0.rhythm', 'required'),
      ('goals.0.target', 'required'),
      ('check_in.weekday_mask', 'required'), ('check_in.question', 'question_required'),
      ('check_in.group_threshold', 'out_of_range'),
      ('check_in.widgets', 'incompatible_widgets:goal_streak_group'))
  ), result::text;
  assert not (public.validate_group_config('[]') ->> 'valid')::boolean;
  assert not (public.validate_group_config(
    '{"name":"A","check_in":{"weekday_mask":3}}') ->> 'valid')::boolean;
  assert not (public.validate_group_config(
    '{"name":"A","check_in":{"schedule":"weekdays","weekday_mask":0}}') ->> 'valid')::boolean;
  assert not (public.validate_group_config(
    '{"name":"A","check_in":{"schedule":"weekdays","weekday_mask":1.5}}') ->> 'valid')::boolean;

  -- Scenarios 19 and 20: a new group needs only a name.
  result := public.create_group_with_config(
    test.id(10), '{"name":"  Seek First  ","time_zone":"America/Denver"}');
  assert result ->> 'name' = 'Seek First';
  assert result ->> 'time_zone' = 'America/Denver';
  assert not (result ->> 'time_zone_fallback')::boolean;
  assert (result ->> 'config_revision')::integer = 1;
  page := public.get_group_page(test.id(10));
  assert page -> 'check_in' ->> 'schedule' = 'daily' and page -> 'check_in' ->> 'mode' = 'quick';
  assert page -> 'check_in' ->> 'question' is null;
  assert (page -> 'check_in' -> 'period' ->> 'partial')::boolean, 'the first day is partial';
  assert (select array_agg(k) = array['participation_current']
    from jsonb_object_keys(page -> 'check_in' -> 'widgets') k);
  assert page -> 'viewer' ->> 'role' = 'owner';
  assert not (page -> 'viewer' ->> 'can_create_personal_goal')::boolean;
  assert page -> 'goals' = '[]'::jsonb and page -> 'personal_goals' = '[]'::jsonb;
  assert (page -> 'group' ->> 'member_count')::integer = 1;

  -- Unknown, missing and non-canonical zones fall back (Q10).
  result := public.create_group_with_config(
    test.id(11), '{"name":"Fallback","time_zone":"posix/America/Denver"}');
  assert result ->> 'time_zone' = 'America/Chicago' and (result ->> 'time_zone_fallback')::boolean;
  result := public.create_group_with_config(test.id(12), '{"name":"No zone","time_zone":42}');
  assert result ->> 'time_zone' = 'America/Chicago' and (result ->> 'time_zone_fallback')::boolean;

  perform public.create_group_with_config(test.id(13), jsonb_build_object(
    'name', 'Configured', 'description', ' Morning study ', 'icon_key', 'book',
    'banner_key', 'dawn', 'banner_focus_y', 20, 'personal_goals_allowed', true,
    'check_in', jsonb_build_object('schedule', 'weekdays', 'weekday_mask', 21, 'mode', 'guided',
      'question', ' What did you read? ', 'group_threshold', 75, 'widgets', '[]'::jsonb)));
  config := public.get_group_config(test.id(13));
  assert config ->> 'description' = 'Morning study';
  assert config -> 'check_in' ->> 'question' = 'What did you read?';
  assert config -> 'check_in' -> 'widgets' = '[]'::jsonb, 'an empty selection is allowed';
  assert (config -> 'check_in' -> 'current' ->> 'weekday_mask')::integer = 21;
  assert (config -> 'check_in' -> 'current' ->> 'group_threshold')::integer = 75;
  assert config -> 'check_in' ->> 'pending' is null;
  assert (select count(*) = 1 from public.group_members where group_id = test.id(13));

  perform test.fails(
    $q$select public.create_group_with_config(test.id(14), '{"name":""}')$q$, '22023');
  perform test.fails(
    $q$select public.create_group_with_config(null, '{"name":"A"}')$q$, '22023', 'invalid_request');
end;
$$;
reset role;

select test.join_at(test.id(10), 2, now());
select test.join_at(test.id(10), 4, now());
select test.leave_at(test.id(10), 4, now());

set local role authenticated;
do $$
declare
  outsider uuid;
  config jsonb;
  revision integer;
begin
  -- Members, outsiders, former members, and other groups' owners cannot configure.
  foreach outsider in array array[test.id(2), test.id(3), test.id(4)] loop
    perform test.sign_in(outsider);
    perform test.fails(
      $q$select public.update_group_settings(test.id(10), 1, '{"name":"Taken"}')$q$, '42501');
    perform test.fails('select public.get_group_config(test.id(10))', '42501');
  end loop;
  perform test.sign_in(test.id(3));
  perform public.create_group_with_config(test.id(20), '{"name":"Elsewhere"}');
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 1, '{"name":"Taken"}')$q$, '42501');
  perform test.fails('select public.get_group_page(test.id(10))', '42501');
  perform test.sign_in(test.id(4));
  perform test.fails('select public.get_group_page(test.id(10))', '42501');
  perform test.fails('select public.get_community_feed(test.id(10))', '42501');
  perform test.sign_in(test.id(2));
  assert public.get_group_page(test.id(10)) -> 'viewer' ->> 'role' = 'member';
  assert not (public.get_group_page(test.id(10)) -> 'viewer' ->> 'can_manage')::boolean;

  perform test.sign_in(test.id(1));
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 1, '{"time_zone":"UTC"}')$q$,
    '22023', 'time_zone_immutable');
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 1, '{"goals":[]}')$q$,
    '22023', 'unknown_field');
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 1, '[]')$q$, '22023', 'invalid_patch');
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 1, '{"check_in":1}')$q$,
    '22023', 'invalid_type');
  -- The placeholder question of a quick group is not an owner's question.
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 1, '{"check_in":{"mode":"guided"}}')$q$,
    '22023', 'question_required');
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 1, '{"check_in":{"widgets":["nope"]}}')$q$,
    '22023', 'incompatible_widgets:nope');
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 1, '{"check_in":{"schedule":"weekdays"}}')$q$,
    '22023', 'required');
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), 7, '{"name":"Stale"}')$q$,
    'PT409', 'config_changed');
  perform test.fails(
    $q$select public.update_group_settings(test.id(10), null, '{"name":"Stale"}')$q$,
    'PT409', 'config_changed');

  config := public.update_group_settings(test.id(10), 1, jsonb_build_object(
    'name', ' Renamed ', 'description', 'Read daily', 'personal_goals_allowed', true,
    'check_in', jsonb_build_object('widgets',
      '["checkin_total_group","participation_current","checkin_total_group"]'::jsonb)));
  assert config ->> 'name' = 'Renamed' and (config ->> 'config_revision')::integer = 2;
  assert config -> 'check_in' -> 'widgets' = '["participation_current","checkin_total_group"]';
  assert config -> 'check_in' ->> 'pending' is null, 'presentation changes add no version';
  assert (select name = 'Renamed' and personal_goals_allowed from public.groups
    where id = test.id(10));

  -- Null means "not provided": it never resets a setting to its default.
  assert public.update_group_settings(test.id(10), 2, '{
    "name": null, "description": null, "personal_goals_allowed": null,
    "check_in": {"widgets": null, "schedule": null, "mode": null, "group_threshold": null}
  }') = config, 'a patch of nulls changes nothing';

  -- The old application's rename remains usable alongside the new settings.
  perform public.rename_group(test.id(10), 'Old client name', 'Renamed');
  assert public.get_group_config(test.id(10)) ->> 'name' = 'Old client name';
end;
$$;
reset role;

rollback;
