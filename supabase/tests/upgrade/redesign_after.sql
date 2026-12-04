do $$
declare
  owner_id constant uuid := 'dd000030-0000-4000-8000-000000000001';
  member_id constant uuid := 'dd000030-0000-4000-8000-000000000002';
  departed_id constant uuid := 'dd000030-0000-4000-8000-000000000003';
begin
  -- Legacy rows are preserved field for field.
  assert (
    select count(*) = 6 and bool_and(
      to_jsonb(g) - array['description', 'icon_key', 'banner_key', 'banner_focus_y', 'time_zone',
        'check_in_widgets', 'personal_goals_allowed', 'config_revision', 'creation_digest',
        'featured_goal_id']
      = to_jsonb(b))
    from public.groups g join groups_before b using (id)
  ), 'legacy group fields are unchanged';
  assert not exists (select * from memberships_before except select * from public.group_members);
  assert not exists (select * from check_ins_before except select * from public.check_ins);
  assert not exists (
    select * from schedules_before except select * from public.group_weekly_check_in_schedules);

  -- The H3 and H4 mapping.
  assert (
    select count(*) = 6 and bool_and(
      g.time_zone = m.zone and v.schedule = m.schedule and v.mode = m.mode
      and v.version = 1 and v.group_threshold = 100 and v.weekday_mask is null)
    from (values
      ('10', 'America/Denver', 'weekly', 'guided'),
      ('20', 'UTC', 'weekly', 'quick'),
      ('30', 'Europe/London', 'daily', 'quick'),
      ('40', 'Asia/Tokyo', 'daily', 'quick'),
      ('50', 'America/Chicago', 'daily', 'guided'),
      ('60', 'Asia/Kolkata', 'weekly', 'quick')
    ) m(suffix, zone, schedule, mode)
    join public.groups g on g.id = ('dd000030-0000-4000-8000-0000000000' || m.suffix)::uuid
    join public.group_check_in_versions v on v.group_id = g.id
  ), 'each legacy shape maps as approved';
  assert (select count(*) = 6 from public.group_check_in_versions);

  -- The cutover period starts on a boundary, began at the migration, and is partial.
  assert (
    select bool_and(
      p.opens_at = v.effective_from and v.activated_at >= v.effective_from and p.partial
        = (v.activated_at > v.effective_from))
    from public.group_check_in_versions v
    cross join lateral private.check_in_period_at(v.group_id, v.activated_at) p
  );

  -- One open span per surviving membership; earlier departures are not invented.
  assert (select count(*) from public.group_membership_spans)
    = (select count(*) from public.group_members);
  assert not exists (
    select 1 from public.group_membership_spans s
    left join public.group_members m
      on m.group_id = s.group_id and m.user_id = s.user_id and m.joined_at = s.joined_at
    where m.group_id is null or s.left_at is not null
  );
  assert not exists (select 1 from public.group_membership_spans where user_id = departed_id);

  -- No credit or post is fabricated from history.
  assert not exists (select 1 from public.check_in_credits);
  assert not exists (select 1 from public.community_posts);

  -- The cutover period cannot count against anyone, even after it closes.
  assert not exists (
    select 1 from public.groups g
    cross join lateral private.personal_check_in_outcomes(g.id, owner_id, now() + interval '20 days') o
    join public.group_check_in_versions v on v.group_id = g.id
    where o.period_date = private.local_date_of(v.effective_from, g.time_zone)
      and o.outcome = 'fail'
  ), 'there is no retroactive obligation';
end;
$$;

-- The old application keeps working after the upgrade.
set role authenticated;
select set_config('request.jwt.claim.sub', 'dd000030-0000-4000-8000-000000000002', false);
do $$
declare
  weekly_group constant uuid := 'dd000030-0000-4000-8000-000000000010';
  retried jsonb;
  feed jsonb;
  page jsonb;
begin
  retried := public.submit_weekly_check_in(
    weekly_group, 'dd000030-0000-4000-8000-000000000102',
    (select (weekly_period ->> 'opens_at')::timestamptz from public.group_check_in_history
      where id = 'dd000030-0000-4000-8000-000000000102'),
    'What did you read?', 'on_track', 'Weekly answer before the redesign');
  assert retried ->> 'id' = 'dd000030-0000-4000-8000-000000000102';
  perform public.submit_check_in(
    weekly_group, 'dd000030-0000-4000-8000-000000000103', 'on_track', 'Old client after cutover');

  feed := public.get_community_feed(weekly_group);
  assert jsonb_array_length(feed -> 'items') = 3, 'all legacy check-ins appear';
  assert (select bool_and(item ->> 'type' = 'legacy_check_in')
    from jsonb_array_elements(feed -> 'items') item);
  assert feed -> 'items' -> 0 ->> 'body' = 'Old client after cutover';
  assert exists (select 1 from jsonb_array_elements(feed -> 'items') item
    where item ->> 'author_name' = 'Group member' and item ->> 'status' = 'needs_support'),
    'a former member keeps their attributed history';

  page := public.get_group_page(weekly_group);
  assert page -> 'check_in' ->> 'schedule' = 'weekly';
  assert page -> 'check_in' ->> 'question' = 'What did you read?';
  assert not (page -> 'check_in' -> 'me' ->> 'credited')::boolean,
    'a legacy post after cutover earns no credit';

  perform public.check_in(
    weekly_group, 'dd000030-0000-4000-8000-000000000201',
    (page -> 'check_in' -> 'period' ->> 'date')::date,
    'The first new answer', 'What did you read?');
  assert (public.get_group_page(weekly_group) -> 'check_in' -> 'me' ->> 'credited')::boolean;
end;
$$;

select set_config('request.jwt.claim.sub', 'dd000030-0000-4000-8000-000000000001', false);
select public.create_group('Made by the old app', 'dd000030-0000-4000-8000-000000000070');
select public.rename_group(
  'dd000030-0000-4000-8000-000000000070', 'Renamed by the old app', 'Made by the old app');
select public.set_weekly_check_in_schedule(
  'dd000030-0000-4000-8000-000000000050', 'enable', null, 'UTC');
reset role;

do $$
begin
  assert (
    select v.schedule = 'daily' and v.mode = 'quick' and g.time_zone = 'America/Chicago'
    from public.groups g join public.group_check_in_versions v on v.group_id = g.id
    where g.id = 'dd000030-0000-4000-8000-000000000070'
  ), 'a group made by the old app gets default settings';
  assert (
    select count(*) = 1 from public.group_membership_spans
    where group_id = 'dd000030-0000-4000-8000-000000000070' and left_at is null
  );
  assert (select count(*) = 1 from public.check_in_credits), 'only the new answer earned credit';
end;
$$;
